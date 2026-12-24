/**
 * The agency's client list: every report grouped by client website, newest first, with the latest score, the trend
 * within the re-run chain, views of the client links and the number of reports. Pure (no DB, no Next APIs), so it's
 * unit-tested in tests/agency-outreach.test.ts; app/agency/data.ts loads the rows.
 */
import { kindLabel, shortDate } from "./labels";

export type ReportRow = {
  id: string;
  domain: string;
  kind: string;
  status: string;
  score: number | null;
  token: string;
  shareToken: string | null;
  createdAt: Date;
  completedAt: Date | null;
  parentReportId: string | null;
  source: string | null;
};

export type TrendLike = { line: string; clear: boolean; points: number };
export type Views = { n: number; last: Date | null };

export type Client = {
  domain: string;
  brand: string;
  /** All of this client's reports, newest first. reports[0] is the latest. */
  reports: ReportRow[];
  latest: ReportRow;
  /** The newest finished report (its score is the client's current score). */
  latestDone: ReportRow | null;
  /** Trend between the newest finished report and the run before it in its chain, when it is a re-run. */
  trend: TrendLike | null;
  /** Scores along the newest finished report's re-run chain, oldest first (only when it has 2+ runs). */
  history: number[];
  views: Views;
};

const isChain = (r: ReportRow) => r.source === "rerun";

export function groupClients(
  rows: ReportRow[],
  o: { brand?: (id: string) => string | null | undefined; views?: Map<string, Views>; trend?: Map<string, TrendLike> } = {},
): Client[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const groups = new Map<string, ReportRow[]>();
  for (const r of [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())) {
    const g = groups.get(r.domain) ?? [];
    g.push(r);
    groups.set(r.domain, g);
  }
  return [...groups.entries()].map(([domain, reports]) => {
    const latest = reports[0];
    const done = reports.filter((r) => r.status === "complete");
    const latestDone = done[0] ?? null;
    // Brand name from the newest finished report that has one.
    const brand = done.map((r) => o.brand?.(r.id)).find((b): b is string => !!b) ?? domain;
    // Trend of the latest finished report's own chain: set when it is a re-run of a finished run (never across chains).
    const trend = latestDone && isChain(latestDone) ? (o.trend?.get(latestDone.id) ?? null) : null;
    // Score history within the newest finished report's chain only (never across separate chains).
    const history: number[] = [];
    for (let r: ReportRow | undefined = latestDone ?? undefined; r; r = isChain(r) && r.parentReportId ? byId.get(r.parentReportId) : undefined) {
      if (r.status === "complete" && r.score != null) history.unshift(r.score);
      if (history.length >= 6) break;
    }
    let n = 0;
    let last: Date | null = null;
    for (const r of reports) {
      const v = o.views?.get(r.id);
      if (!v) continue;
      n += v.n;
      if (v.last && (!last || v.last > last)) last = v.last;
    }
    return { domain, brand, reports, latest, latestDone, trend, history: history.length > 1 ? history : [], views: { n, last } };
  });
}

/** "Pro · Dec 24" for a report line. */
export const reportLine = (r: ReportRow, now = new Date()) => `${kindLabel(r.kind)} · ${shortDate(r.createdAt, now)}`;

/** Lowercase text the search box matches: domain and brand. */
export const searchText = (c: Pick<Client, "domain" | "brand">) => `${c.domain} ${c.brand}`.toLowerCase();

/** One CSV row per client: domain, brand, latest kind, latest date, score, trend, views, client link. */
export const CLIENT_CSV_HEAD = ["domain", "brand", "latest kind", "latest date", "score", "trend", "views", "client link"];
export function clientCsvRow(c: Client, link: string | null): (string | number | null)[] {
  const r = c.latestDone ?? c.latest;
  return [c.domain, c.brand, kindLabel(r.kind), (r.completedAt ?? r.createdAt).toISOString().slice(0, 10), c.latestDone?.score ?? null, c.trend?.line ?? "", c.views.n, link ?? ""];
}
