import "server-only";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { ensureShareToken } from "@/lib/reports";
import { appUrl } from "@/lib/env";
import { clientViewUrl, viewStats } from "@/lib/report-views";
import { agencyRerunEligibility, runMetrics, trendOf, type Eligibility, type Trend } from "@/lib/agency-rerun";
import { checkFacts, type CheckFacts, type FactsMetrics } from "./outreach";
import { groupClients, type Client, type ReportRow } from "./clients";

/** Reports shown on the dashboard (and in the CSV), newest first. */
export const DASHBOARD_LIMIT = 300;

export type Dashboard = {
  rows: ReportRow[];
  facts: Map<string, CheckFacts | null>;
  views: Awaited<ReturnType<typeof viewStats>>;
  trends: Map<string, Trend>;
  clients: Client[];
  rerun: Map<string, Eligibility>;
};

/** Everything the agency dashboard and the client CSV show, from a few queries. */
export async function loadDashboard(agencyId: string): Promise<Dashboard> {
  const db = await getDb();
  const R = schema.reports;
  const rows: ReportRow[] = await db
    .select({
      id: R.id,
      domain: R.domain,
      kind: R.kind,
      status: R.status,
      score: R.score,
      token: R.accessToken,
      shareToken: R.shareToken,
      createdAt: R.createdAt,
      completedAt: R.completedAt,
      parentReportId: R.parentReportId,
      source: R.source,
    })
    .from(R)
    .where(eq(R.agencyId, agencyId))
    .orderBy(desc(R.createdAt))
    .limit(DASHBOARD_LIMIT);
  // Measured facts for finished reports (brand name; numbers for the quick checks' outreach messages).
  const doneIds = rows.filter((r) => r.status === "complete").map((r) => r.id);
  const metricRows = doneIds.length
    ? await db
        .select({ id: R.id, site: sql<FactsMetrics["site"]>`${R.metrics}->'site'`, overall: sql<FactsMetrics["overall"]>`${R.metrics}->'overall'`, brands: sql<FactsMetrics["brands"]>`${R.metrics}->'brands'`, engines: sql<FactsMetrics["engines"]>`${R.metrics}->'engines'` })
        .from(R)
        .where(inArray(R.id, doneIds))
    : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const facts = new Map(metricRows.map((m) => [m.id, checkFacts(m, byId.get(m.id)?.domain ?? "")]));

  // Trend for every finished re-run whose parent finished too (like-for-like comparison, lib/compare).
  const pairs = rows.filter((r) => r.source === "rerun" && r.status === "complete" && r.parentReportId).map((r) => [r.parentReportId!, r.id] as const);
  const runs = await runMetrics([...new Set(pairs.flat())]);
  const trends = new Map<string, Trend>();
  for (const [p, c] of pairs) {
    const before = runs.get(p);
    const now = runs.get(c);
    const t = before && now ? trendOf(before, now) : null;
    if (t) trends.set(c, t);
  }

  const views = await viewStats(doneIds);
  const clients = groupClients(rows, { brand: (id) => facts.get(id)?.brand, views, trend: trends });
  const hasChild = new Set(rows.filter((r) => r.source === "rerun" && r.parentReportId).map((r) => r.parentReportId!));
  const now = new Date();
  const rerun = new Map<string, Eligibility>();
  for (const r of rows) {
    if (r.kind !== "snapshot" && r.kind !== "pro") continue;
    rerun.set(r.id, agencyRerunEligibility({ ...r, agencyId }, hasChild.has(r.id), now));
  }
  return { rows, facts, views, trends, clients, rerun };
}

/** The tracked client link (/v/<id>?s=) of a finished report: counts the client's views, then shows the report. */
export async function clientLink(r: Pick<ReportRow, "id" | "shareToken" | "status">): Promise<string | null> {
  if (r.status !== "complete") return null;
  return clientViewUrl(appUrl, r.id, await ensureShareToken(r));
}
