import "server-only";
import { and, eq, inArray, ne } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

type Report = typeof schema.reports.$inferSelect;
const DAY = 864e5;
// RERUN_FROM_DAYS_OVERRIDE exists only for local testing; production uses 7.
export const RERUN_FROM_DAYS = process.env.NODE_ENV !== "production" && process.env.RERUN_FROM_DAYS_OVERRIDE ? Number(process.env.RERUN_FROM_DAYS_OVERRIDE) : 7;
export const RERUN_UNTIL_DAYS = 60;

export type RerunStatus =
  | { state: "none" } // not entitled (free check, agency report, or already a re-run)
  | { state: "used"; childId: string; childToken: string }
  | { state: "early"; availableFrom: Date }
  | { state: "expired" }
  | { state: "available"; until: Date };

/** Pro includes one re-run; Snapshot gets one with the $39 add-on. Never for free checks, agency reports or re-runs. Pure. */
export function rerunEntitled(r: { kind: string; source?: string | null; agencyId?: string | null }, addons: readonly string[] | null | undefined): boolean {
  if (r.source === "rerun" || r.agencyId) return false;
  if (r.kind === "pro") return true;
  return r.kind === "snapshot" && (addons ?? []).includes("rerun");
}

/** The re-run window for a delivered report: day RERUN_FROM_DAYS to day RERUN_UNTIL_DAYS. Pure. */
export function rerunWindow(completedAt: Date | number) {
  const done = new Date(completedAt).getTime();
  return { from: new Date(done + RERUN_FROM_DAYS * DAY), until: new Date(done + RERUN_UNTIL_DAYS * DAY) };
}

async function orderAddons(orderId: string | null) {
  if (!orderId) return [];
  const db = await getDb();
  const [o] = await db.select({ addons: schema.orders.addons }).from(schema.orders).where(eq(schema.orders.id, orderId));
  return o?.addons ?? [];
}

/** Is this report entitled to a re-run (looks up the order's add-ons for a Snapshot)? */
export async function hasRerun(r: Pick<Report, "kind" | "source" | "agencyId" | "orderId">) {
  if (!rerunEntitled(r, ["rerun"])) return false; // cheap checks first (a Snapshot passes here only if it could have the add-on)
  return r.kind === "pro" || rerunEntitled(r, await orderAddons(r.orderId));
}

/** Pro includes one re-run; Snapshot gets one with the $39 add-on. Usable from day 7 to day 60 after delivery. */
export async function rerunStatus(r: Report): Promise<RerunStatus> {
  if (r.status !== "complete" || !["snapshot", "pro"].includes(r.kind) || !(await hasRerun(r))) return { state: "none" };
  const db = await getDb();
  const [child] = await db
    .select({ id: schema.reports.id, token: schema.reports.accessToken })
    .from(schema.reports)
    // An unpaid $39 re-run (checkout abandoned) doesn't use up anything.
    .where(and(eq(schema.reports.parentReportId, r.id), eq(schema.reports.source, "rerun"), ne(schema.reports.status, "awaiting_payment")))
    .limit(1);
  if (child) return { state: "used", childId: child.id, childToken: child.token };
  const { from, until } = rerunWindow(r.completedAt ?? r.createdAt);
  if (Date.now() < from.getTime()) return { state: "early", availableFrom: from };
  if (Date.now() > until.getTime()) return { state: "expired" };
  return { state: "available", until };
}

/* ------------------------------------------------------------------------------------------------------------------
 * Paid re-runs ($39, TIERS.rerun): the next purchase after the included re-run, or for a Snapshot without the add-on.
 * Re-runs form a chain: original -> re-run -> re-run ... Each child's parentReportId is the run before it (always the
 * newest complete one), so the reports_one_rerun index (one re-run child per parent) keeps holding.
 * ---------------------------------------------------------------------------------------------------------------- */

/** The fields of a report in a re-run chain that eligibility needs. */
export type ChainNode = Pick<Report, "id" | "kind" | "status" | "source" | "agencyId" | "parentReportId" | "completedAt" | "createdAt" | "accessToken">;
/** The report being re-run, plus its order's state. */
export type ExtraRerunSubject = ChainNode & { orderStatus: string | null; addons: readonly string[] | null };

export type ExtraRerunReason =
  | "not_paid"
  | "not_complete"
  | "agency"
  | "kind"
  | "not_newest"
  | "running"
  | "child_failed"
  | "too_early"
  | "included_available"
  | "upgraded";
export type ExtraRerunEligibility = { ok: true } | { ok: false; reason: ExtraRerunReason; newest?: ChainNode; availableFrom?: Date; upgradedTo?: ChainNode };

/** Order states that count as paid for a re-run (dev_unpaid only exists locally, without Stripe). */
const PAID_FOR_RERUN = ["paid", "partially_refunded", "dev_unpaid"];
/** A child in one of these states is being built right now. */
export const RUNNING_STATUSES = ["queued", "site_analysis", "prompting", "running_engines", "extracting", "scoring", "recommending"];
/** A Snapshot -> Pro upgrade in one of these states has replaced the Snapshot (an unpaid draft hasn't). */
const UPGRADE_LIVE = [...RUNNING_STATUSES, "complete"];
const time = (d: Date | string | number | null | undefined) => (d == null ? 0 : new Date(d).getTime());

/** Chain order: each node's depth (0 = the original). Pure. */
function depths(chain: readonly ChainNode[]) {
  const byId = new Map(chain.map((c) => [c.id, c]));
  const depth = new Map<string, number>();
  const of = (c: ChainNode, guard = 0): number => {
    if (depth.has(c.id)) return depth.get(c.id)!;
    const parent = c.source === "rerun" && c.parentReportId ? byId.get(c.parentReportId) : undefined;
    const d = parent && guard < 100 ? of(parent, guard + 1) + 1 : 0;
    depth.set(c.id, d);
    return d;
  };
  chain.forEach((c) => of(c));
  return depth;
}

/** The newest complete report in a chain (deepest; ties by completion time). Pure. */
export function newestComplete<T extends ChainNode>(chain: readonly T[]): T | undefined {
  const d = depths(chain);
  return chain
    .filter((c) => c.status === "complete")
    .sort((a, b) => d.get(b.id)! - d.get(a.id)! || time(b.completedAt) - time(a.completedAt))[0];
}

/**
 * Can this report be re-run for $39? Pure: `chain` is every report in its re-run chain (itself included), `now` the
 * current time. Eligible when it is paid, complete, not an agency report, a Snapshot or Pro, the newest complete run of
 * its chain, with no re-run being built, at least RERUN_FROM_DAYS after it completed; and either its included re-run
 * is used or expired, or it's a Snapshot without the add-on, or it's itself a re-run. Never for a Snapshot chain that
 * was upgraded to a Pro Report (`upgradedTo`, the source 'upgrade' child of the chain's original): the Pro Report
 * asks more questions and includes its own re-run, so that's where the next run belongs.
 */
export function extraRerunEligibility(
  report: ExtraRerunSubject,
  chain: readonly ChainNode[],
  now: Date | number = Date.now(),
  upgradedTo?: ChainNode | null,
): ExtraRerunEligibility {
  if (report.agencyId) return { ok: false, reason: "agency" };
  if (report.kind !== "snapshot" && report.kind !== "pro") return { ok: false, reason: "kind" };
  if (!report.orderStatus || !PAID_FOR_RERUN.includes(report.orderStatus)) return { ok: false, reason: "not_paid" };
  if (report.status !== "complete") return { ok: false, reason: "not_complete" };
  if (report.kind === "snapshot" && upgradedTo && upgradedTo.source === "upgrade" && UPGRADE_LIVE.includes(upgradedTo.status)) {
    return { ok: false, reason: "upgraded", upgradedTo };
  }
  const all = chain.some((c) => c.id === report.id) ? chain : [...chain, report];
  const newest = newestComplete(all);
  if (newest && newest.id !== report.id) return { ok: false, reason: "not_newest", newest };
  const child = all.find((c) => c.source === "rerun" && c.parentReportId === report.id);
  if (child && RUNNING_STATUSES.includes(child.status)) return { ok: false, reason: "running" };
  if (child?.status === "failed") return { ok: false, reason: "child_failed" };
  const { from, until } = rerunWindow(report.completedAt ?? report.createdAt);
  const t = new Date(now).getTime();
  if (t < from.getTime()) return { ok: false, reason: "too_early", availableFrom: from };
  // An unpaid child (an abandoned $39 checkout) doesn't use up the included re-run.
  const includedUsed = !!child && child.status !== "awaiting_payment" && child.status !== "draft";
  if (report.source === "rerun") return { ok: true };
  if (!rerunEntitled(report, report.addons)) return { ok: true }; // Snapshot without the add-on
  if (includedUsed || t > until.getTime()) return { ok: true };
  return { ok: false, reason: "included_available" };
}

/** What to tell the owner when a re-run link can't be used. */
export function extraRerunMessage(e: Exclude<ExtraRerunEligibility, { ok: true }>): string {
  const day = (d?: Date) => (d ? d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" }) : "");
  switch (e.reason) {
    case "not_newest":
      return `There's a newer run of this report${e.newest?.completedAt ? ` from ${day(new Date(e.newest.completedAt))}` : ""}. A re-run is always compared with the newest run, so start it from there.`;
    case "running":
      return "A re-run of this report is being built right now. It'll be ready in about 10 minutes, and we'll email you the link.";
    case "child_failed":
      return "The last re-run of this report didn't finish. Reply to your order email and we'll run it again for you, free.";
    case "too_early":
      return `Re-runs open 7 days after a report, so your fixes have time to show. This one opens on ${day(e.availableFrom)}.`;
    case "upgraded":
      return "You upgraded this Snapshot to a Pro Report, which includes a free re-run of all its questions. Start your next run from the Pro Report.";
    case "included_available":
      return "Your included re-run is still available, so this one is free. Start it from your report.";
    case "not_complete":
      return "This report isn't finished yet. You can re-run it 7 days after it's ready.";
    case "not_paid":
      return "Only paid reports can be re-run. If you were refunded, you can buy a new report instead.";
    case "agency":
      return "Agency reports are re-run from your agency dashboard.";
    default:
      return "This report can't be re-run.";
  }
}

/**
 * Every report in the re-run chain of `r` (itself included): up through re-run parents to the original, then down
 * through re-run children. Children of any status are included (callers decide what counts).
 */
export async function loadRerunChain(r: Report): Promise<Report[]> {
  const db = await getDb();
  const R = schema.reports;
  const chain: Report[] = [r];
  let cur = r;
  for (let i = 0; i < 50 && cur.source === "rerun" && cur.parentReportId; i++) {
    const [p] = await db.select().from(R).where(eq(R.id, cur.parentReportId));
    if (!p || chain.some((c) => c.id === p.id)) break;
    chain.unshift(p);
    cur = p;
  }
  cur = r;
  for (let i = 0; i < 50; i++) {
    const [c] = await db.select().from(R).where(and(eq(R.parentReportId, cur.id), eq(R.source, "rerun"))).limit(1);
    if (!c || chain.some((x) => x.id === c.id)) break;
    chain.push(c);
    cur = c;
  }
  return chain;
}

/** The order status and add-ons behind a report (a re-run child has its own order, or its parent's for the included one). */
export async function orderState(orderId: string | null) {
  if (!orderId) return { orderStatus: null, addons: [] as string[] };
  const db = await getDb();
  const [o] = await db.select({ status: schema.orders.status, addons: schema.orders.addons }).from(schema.orders).where(eq(schema.orders.id, orderId));
  return { orderStatus: o?.status ?? null, addons: o?.addons ?? [] };
}

/** The Pro Report a Snapshot chain was upgraded to (paid: being built or complete), if any. */
export async function upgradeOf(chain: readonly Report[]): Promise<Report | null> {
  const root = chain[0];
  if (!root || root.kind !== "snapshot") return null;
  const db = await getDb();
  const R = schema.reports;
  const [u] = await db
    .select()
    .from(R)
    .where(and(eq(R.parentReportId, root.id), eq(R.source, "upgrade"), inArray(R.status, UPGRADE_LIVE)))
    .limit(1);
  return u ?? null;
}

/** Eligibility for a $39 re-run, with the chain loaded from the database. */
export async function checkExtraRerun(r: Report, now = Date.now()) {
  const chain = await loadRerunChain(r);
  const [state, upgradedTo] = await Promise.all([orderState(r.orderId), r.kind === "snapshot" ? upgradeOf(chain) : null]);
  return { chain, eligibility: extraRerunEligibility({ ...r, ...state }, chain, now, upgradedTo) };
}

export const rerunCheckoutHref = (r: { id: string; accessToken: string }, credit = false) =>
  `/checkout?${new URLSearchParams({ tier: "rerun", rerunOf: r.id, rt: r.accessToken, ...(credit ? { credit: "1" } : {}) })}`;

/** What the report page offers next for re-runs (owner only). */
export type RerunOffer =
  | { state: "newer"; href: string; date: string }
  | { state: "upgraded"; href: string; date: string }
  | { state: "offer"; variant: "another" | "addon" | "again"; href: string; date: string };

export async function extraRerunOffer(r: Report, now = Date.now()): Promise<RerunOffer | null> {
  if (r.agencyId || r.whiteLabel || r.status !== "complete" || (r.kind !== "snapshot" && r.kind !== "pro")) return null;
  const { eligibility: e } = await checkExtraRerun(r, now);
  if (!e.ok) {
    if (e.reason === "not_newest" && e.newest) {
      return { state: "newer", href: `/r/${e.newest.id}?t=${encodeURIComponent(e.newest.accessToken)}#changes`, date: new Date(e.newest.completedAt ?? e.newest.createdAt).toISOString() };
    }
    if (e.reason === "upgraded" && e.upgradedTo) {
      const u = e.upgradedTo;
      return { state: "upgraded", href: `/r/${u.id}?t=${encodeURIComponent(u.accessToken)}#rerun`, date: new Date(u.completedAt ?? u.createdAt).toISOString() };
    }
    return null;
  }
  const date = new Date(r.completedAt ?? r.createdAt).toISOString();
  const href = rerunCheckoutHref(r);
  if (r.source === "rerun") return { state: "offer", variant: "again", href, date };
  const st = await orderState(r.orderId);
  if (r.kind === "snapshot" && !rerunEntitled(r, st.addons)) return { state: "offer", variant: "addon", href, date };
  return { state: "offer", variant: "another", href, date };
}
