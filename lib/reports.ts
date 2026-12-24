import "server-only";
import crypto from "node:crypto";
import { and, desc, eq, gt, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, env } from "@/lib/env";
import { runReport } from "@/lib/pipeline/runner";
import type { ReportKind } from "@/lib/pipeline/presets";
import { sendReportLinks, type ReportLinkItem } from "@/lib/email";
import { rerunStatus } from "@/lib/rerun";

export function newToken() {
  return crypto.randomBytes(24).toString("base64url");
}

export { tokenOk, reportAccess, type Access } from "@/lib/access";

/** The report's read-only share token, created on first use (race-safe: the first writer wins). */
export async function ensureShareToken(r: { id: string; shareToken?: string | null }): Promise<string> {
  if (r.shareToken) return r.shareToken;
  const db = await getDb();
  const fresh = newToken();
  await db.update(schema.reports).set({ shareToken: fresh }).where(and(eq(schema.reports.id, r.id), isNull(schema.reports.shareToken)));
  const [row] = await db.select({ s: schema.reports.shareToken }).from(schema.reports).where(eq(schema.reports.id, r.id));
  return row?.s ?? fresh;
}

export async function getReport(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await getDb();
  const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, id));
  return r ?? null;
}

export async function createReport(input: {
  kind: ReportKind;
  domain: string;
  email?: string | null;
  source?: string | null;
  status?: "queued" | "awaiting_payment" | "draft";
  agencyId?: string | null;
  whiteLabel?: unknown;
  competitors?: unknown;
  parentReportId?: string | null;
  marketingConsent?: boolean;
}) {
  const db = await getDb();
  const [r] = await db
    .insert(schema.reports)
    .values({
      kind: input.kind,
      domain: input.domain,
      email: input.email ?? null,
      source: input.source ?? null,
      status: input.status ?? "queued",
      accessToken: newToken(),
      agencyId: input.agencyId ?? null,
      whiteLabel: input.whiteLabel ?? null,
      competitors: input.competitors ?? null,
      parentReportId: input.parentReportId ?? null,
      marketingConsent: !!input.marketingConsent,
      consentAt: input.marketingConsent ? new Date() : null,
      progress: { step: "queued", done: 0, total: 0, messages: [{ at: new Date().toISOString(), text: "Queued" }] },
    })
    .returning();
  return r;
}

/** Recent *completed*, fully real teaser for the same domain (3 days) → reuse its results instead of paying again. */
export async function recentTeaser(domain: string) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.reports)
    .where(
      and(
        eq(schema.reports.domain, domain),
        eq(schema.reports.kind, "teaser"),
        eq(schema.reports.status, "complete"),
        gt(schema.reports.createdAt, new Date(Date.now() - 3 * 864e5)),
      ),
    )
    .orderBy(desc(schema.reports.createdAt))
    .limit(10);
  // Never reuse anything that contains demo answers: check both the flag and how each engine was collected.
  return (
    rows.find((r) => {
      const via = (r.metrics as { engineVia?: Record<string, string> } | null)?.engineVia ?? {};
      return !r.demo && Object.keys(via).length > 0 && !Object.values(via).includes("demo");
    }) ?? null
  );
}

/**
 * Give a new requester their own copy of a recent result: own access token and own email,
 * so one visitor never sees another visitor's report link or email address.
 */
export async function cloneTeaser(src: typeof schema.reports.$inferSelect, email: string | null, source: string | null, consent = false) {
  const db = await getDb();
  const [r] = await db
    .insert(schema.reports)
    .values({
      kind: "teaser",
      domain: src.domain,
      email,
      source,
      marketingConsent: !!email && consent,
      consentAt: email && consent ? new Date() : null,
      status: "complete",
      accessToken: newToken(),
      demo: src.demo,
      score: src.score,
      metrics: src.metrics,
      recommendations: src.recommendations,
      fixkit: src.fixkit,
      techAudit: src.techAudit,
      summary: src.summary,
      competitors: src.competitors,
      progress: { step: "complete", done: 1, total: 1, messages: [{ at: new Date().toISOString(), text: "Your report is ready." }] },
      startedAt: new Date(),
      completedAt: src.completedAt ?? new Date(),
      parentReportId: src.id,
    })
    .returning();
  return r;
}

/** Fixed-window rate limiter stored in Postgres (no extra vendor). */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<boolean> {
  const db = await getDb();
  const now = new Date();
  const [row] = await db
    .insert(schema.rateLimits)
    .values({ key, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: schema.rateLimits.key,
      set: {
        count: sql`case when ${schema.rateLimits.windowStart} < ${new Date(now.getTime() - windowMs)} then 1 else ${schema.rateLimits.count} + 1 end`,
        windowStart: sql`case when ${schema.rateLimits.windowStart} < ${new Date(now.getTime() - windowMs)} then ${now} else ${schema.rateLimits.windowStart} end`,
      },
    })
    .returning();
  return (row?.count ?? 1) <= limit;
}

export async function teasersToday() {
  const db = await getDb();
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.reports)
    .where(and(eq(schema.reports.kind, "teaser"), gt(schema.reports.createdAt, new Date(Date.now() - 864e5))));
  return r?.n ?? 0;
}

export function teaserCapReached(n: number) {
  return n >= env.TEASER_DAILY_CAP;
}

/** Kick off a run without blocking the request. Uses after() so it survives the response. */
export async function kickoff(reportId: string) {
  const { after } = await import("next/server");
  after(() => runReport(reportId));
}

export async function track(name: string, props?: Record<string, unknown>, reportId?: string) {
  try {
    const db = await getDb();
    await db.insert(schema.events).values({ name, props: props ?? null, reportId: reportId ?? null });
  } catch {}
}

/** Same answer whether or not we have reports for an address, so /reports can't be used to find out who's a customer. */
export const RESEND_REPLY = "If we have reports for that address, we've emailed them. Check your inbox (and spam folder) in a minute or two.";

const shortDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/** What to say about a report's re-run in the links email. */
async function rerunLine(r: typeof schema.reports.$inferSelect, listed: ReadonlySet<string> = new Set()): Promise<string | null> {
  const st = await rerunStatus(r);
  if (st.state === "used" && listed.has(st.childId)) return "done, listed just below";
  if (st.state === "early") return `opens ${shortDay(st.availableFrom)}`;
  if (st.state === "available") return `open now, until ${shortDay(st.until)} (start it from the report)`;
  if (st.state === "used") return `done, see what changed: ${appUrl}/r/${st.childId}?t=${st.childToken}#changes`;
  if (st.state === "expired") return "the re-run window has closed";
  return null;
}

type ChainItem = { id: string; parentReportId?: string | null; source?: string | null; completedAt?: Date | null; createdAt: Date };

/**
 * Paid reports grouped into chains for the links email: each original report followed by its re-runs and upgrade
 * in order (original → re-run → re-run), newest chain first. Reports whose parent isn't in the list start their own
 * chain. Pure.
 */
export function orderReportChains<T extends ChainItem>(rows: readonly T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const at = (r: T) => (r.completedAt ?? r.createdAt).getTime();
  const rootOf = (r: T) => {
    let cur = r;
    for (let i = 0; i < 50; i++) {
      const p = cur.parentReportId && (cur.source === "rerun" || cur.source === "upgrade") ? byId.get(cur.parentReportId) : undefined;
      if (!p) break;
      cur = p;
    }
    return cur.id;
  };
  const chains = new Map<string, T[]>();
  for (const r of rows) {
    const k = rootOf(r);
    chains.set(k, [...(chains.get(k) ?? []), r]);
  }
  return [...chains.values()]
    .map((c) => c.sort((a, b) => at(a) - at(b)))
    .sort((a, b) => Math.max(...b.map(at)) - Math.max(...a.map(at)))
    .flat();
}

/**
 * Email every report we have for this address to that address: paid reports (with plan and re-run status) and the
 * five most recent free checks. Never agency (white-label) reports. Sends nothing when there are none.
 */
export async function emailReportLinks(email: string) {
  const db = await getDb();
  const R = schema.reports;
  const rows = await db
    .select()
    .from(R)
    // Agency (white-label) reports never go out in a WhyThem-branded email: their email is the agency's client or
    // contact, and agencies get their links from the dashboard.
    .where(
      and(
        sql`lower(${R.email}) = ${email.trim().toLowerCase()}`,
        inArray(R.kind, ["teaser", "snapshot", "pro"]),
        notInArray(R.status, ["draft", "awaiting_payment", "failed"]),
        isNull(R.agencyId),
      ),
    )
    .orderBy(desc(R.createdAt))
    .limit(40)
    .then((xs) => xs.filter((r) => !r.whiteLabel));
  const base = appUrl;
  const paid = orderReportChains(rows.filter((r) => r.kind !== "teaser"));
  const free = rows.filter((r) => r.kind === "teaser" && r.status === "complete").slice(0, 5);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const items: ReportLinkItem[] = [];
  for (const r of [...paid, ...free]) {
    const brand = (r.metrics as { site?: { brandName?: string } } | null)?.site?.brandName ?? r.domain;
    const done = r.status === "complete";
    const teaser = r.kind === "teaser";
    const parent = !teaser && r.parentReportId && (r.source === "rerun" || r.source === "upgrade") ? byId.get(r.parentReportId) : undefined;
    items.push({
      kind: r.kind,
      domain: r.domain,
      brand,
      date: r.completedAt ?? r.createdAt,
      url: `${base}/${teaser ? "t" : "r"}/${r.id}?t=${r.accessToken}`,
      planUrl: done ? `${base}/p/${r.id}?t=${r.accessToken}` : null,
      rerun: done && !teaser ? await rerunLine(r, new Set(paid.map((x) => x.id))) : null,
      building: !done,
      isRerun: r.source === "rerun",
      follows: parent ? { date: parent.completedAt ?? parent.createdAt, how: r.source === "upgrade" ? "upgrade" : "rerun" } : null,
    });
  }
  await track("report_links_requested", { reports: items.length });
  return sendReportLinks(email, items);
}
