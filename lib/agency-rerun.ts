import "server-only";
/**
 * Agency re-runs: run a client's Snapshot or Pro again for 1 credit of the same kind, chained to the newest run so the
 * new report shows "What changed" against it (the same chain shape as paid re-runs: source "rerun", parentReportId set,
 * agencyId set, no order). The credit is spent in the same statement that creates the child, and given back
 * automatically if the child ends failed (returnFailedRerunCredits, run whenever the dashboard loads).
 */
import crypto from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { carriedPlanState } from "@/lib/plan";
import { RERUN_FROM_DAYS } from "@/lib/rerun";
import { compareRuns, type RunLike } from "@/lib/compare";
import { track } from "@/lib/reports";

const DAY = 864e5;
export type RerunCredit = "snapshot" | "pro";
type Report = typeof schema.reports.$inferSelect;

export type Eligibility =
  | { ok: true; credit: RerunCredit }
  | { ok: false; reason: "not_agency" | "kind" | "not_complete" | "not_newest" | "too_early"; availableFrom?: Date };

/**
 * Can this agency report be re-run now? Complete Snapshot or Pro, at least RERUN_FROM_DAYS (7) days after it finished,
 * and the newest run in its chain (no re-run child yet). Pure.
 */
export function agencyRerunEligibility(
  r: Pick<Report, "agencyId" | "kind" | "status" | "completedAt" | "createdAt">,
  hasChild: boolean,
  now = new Date(),
): Eligibility {
  if (!r.agencyId) return { ok: false, reason: "not_agency" };
  if (r.kind !== "snapshot" && r.kind !== "pro") return { ok: false, reason: "kind" };
  if (r.status !== "complete") return { ok: false, reason: "not_complete" };
  if (hasChild) return { ok: false, reason: "not_newest" };
  const from = new Date(new Date(r.completedAt ?? r.createdAt).getTime() + RERUN_FROM_DAYS * DAY);
  if (now.getTime() < from.getTime()) return { ok: false, reason: "too_early", availableFrom: from };
  return { ok: true, credit: r.kind };
}

const rowsOf = <T>(r: unknown) => (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? [])) as T[];

/** The re-run child of a report, if any (at most one: the reports_one_rerun index). */
async function childOf(reportId: string) {
  const db = await getDb();
  const [c] = await db
    .select({ id: schema.reports.id, status: schema.reports.status })
    .from(schema.reports)
    .where(and(eq(schema.reports.parentReportId, reportId), eq(schema.reports.source, "rerun")))
    .limit(1);
  return c ?? null;
}

/** A draft child older than this stopped between its INSERT and being queued: nothing will pick it up again. */
export const STUCK_DRAFT_MINUTES = 15;
/** The runner gives up after this many attempts (lib/pipeline/runner.ts resumeStalled only retries attempts < 4). */
export const MAX_ATTEMPTS = 4;

/**
 * Give back the credit of every failed agency re-run of this agency, exactly once each. One statement per agency: the
 * child is marked (config.agencyRerun.returned) and moved out of the chain (source "rerun_failed", which frees the
 * parent for another re-run) in the same statement that adds the credit back. Returns how many credits came back.
 *
 * "Failed" includes children that will never finish on their own, which the same statement marks failed:
 * - a draft older than STUCK_DRAFT_MINUTES (the setup stopped before queuing it; the dashboard can't resume it because
 *   the parent no longer counts as the newest run), and
 * - a run that used all its attempts (the last one killed by the function timeout, so it never threw and was never
 *   marked failed) and holds no live lock.
 */
export async function returnFailedRerunCredits(agencyId: string, now = new Date()): Promise<number> {
  const db = await getDb();
  const draftBefore = new Date(now.getTime() - STUCK_DRAFT_MINUTES * 60e3);
  const res = await db.execute(sql`
    with failed as (
      update reports
      set source = 'rerun_failed',
          error = case when status = 'failed' then error else 'This re-run stopped before it finished. The credit was returned.' end,
          status = 'failed',
          locked_until = null,
          config = jsonb_set(coalesce(config, '{}'::jsonb), '{agencyRerun,returned}', 'true'::jsonb, true)
      where agency_id = ${agencyId} and source = 'rerun'
        and config ? 'agencyRerun' and coalesce((config->'agencyRerun'->>'returned')::boolean, false) = false
        and (
          status = 'failed'
          or (status = 'draft' and created_at < ${draftBefore})
          or (status not in ('complete', 'failed', 'draft') and attempts >= ${MAX_ATTEMPTS} and (locked_until is null or locked_until < ${now}))
        )
      returning config->'agencyRerun'->>'credit' as credit
    ),
    n as (
      select count(*) filter (where credit = 'snapshot')::int as snap, count(*) filter (where credit = 'pro')::int as pro from failed
    )
    update agencies set credits_snapshot = credits_snapshot + n.snap, credits_pro = credits_pro + n.pro
    from n where agencies.id = ${agencyId} and (n.snap > 0 or n.pro > 0)
    returning n.snap + n.pro as returned
  `);
  return Number(rowsOf<{ returned: number }>(res)[0]?.returned ?? 0);
}

export type StartResult =
  | { ok: true; childId: string; resumed?: boolean }
  | { ok: false; reason: Exclude<Eligibility, { ok: true }>["reason"] | "not_found" | "credits"; availableFrom?: Date };

/**
 * Start an agency re-run of `reportId` for `agencyId`. Spends 1 credit of the report's kind and creates the chained
 * child in ONE statement (no credit → no child; a parallel second click hits the one-re-run index and spends nothing),
 * then copies the questions and queues it. `kick` starts the run (the dashboard passes kickoff).
 */
export async function startAgencyRerun(agencyId: string, reportId: string, kick: (id: string) => Promise<void>, now = new Date()): Promise<StartResult> {
  const db = await getDb();
  const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, reportId));
  if (!r || r.agencyId !== agencyId) return { ok: false, reason: "not_found" };
  await returnFailedRerunCredits(agencyId, now); // a failed (or stuck) earlier attempt frees the slot and its credit first
  const existing = await childOf(r.id);
  if (existing?.status === "draft") {
    // An earlier click created the child but stopped before queuing it: finish that one (the credit is already spent).
    await finishSetup(r, existing.id, kick);
    return { ok: true, childId: existing.id, resumed: true };
  }
  const el = agencyRerunEligibility(r, !!existing, now);
  if (!el.ok) return el;

  const col = el.credit === "pro" ? sql.raw("credits_pro") : sql.raw("credits_snapshot");
  const config = JSON.stringify({ agencyRerun: { credit: el.credit, returned: false } });
  const progress = JSON.stringify({ step: "queued", done: 0, total: 0, messages: [{ at: now.toISOString(), text: "Queued" }] });
  const token = crypto.randomBytes(24).toString("base64url"); // same shape as lib/reports newToken
  let childId: string | undefined;
  try {
    const res = await db.execute(sql`
      with spent as (
        update agencies set ${col} = ${col} - 1 where id = ${agencyId} and ${col} > 0 returning id
      )
      insert into reports (access_token, kind, status, domain, brand_id, email, source, agency_id, parent_report_id, white_label, competitors, config, progress)
      select ${token}, p.kind, 'draft', p.domain, p.brand_id, p.email, 'rerun', p.agency_id, p.id, p.white_label, p.competitors, ${config}::jsonb, ${progress}::jsonb
      from reports p, spent
      where p.id = ${r.id}
      returning id
    `);
    childId = rowsOf<{ id: string }>(res)[0]?.id;
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    return { ok: false, reason: "not_newest" }; // a parallel click got there first (nothing was spent)
  }
  if (!childId) return { ok: false, reason: "credits" };
  await finishSetup(r, childId, kick);
  return { ok: true, childId };
}

/** Copy the parent's questions (once), carry the ticked plan fixes, then queue and start the child. Safe to repeat. */
async function finishSetup(parent: Report, childId: string, kick: (id: string) => Promise<void>) {
  const db = await getDb();
  const [hasPrompt] = await db.select({ id: schema.prompts.id }).from(schema.prompts).where(eq(schema.prompts.reportId, childId)).limit(1);
  if (!hasPrompt) {
    const prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, parent.id)).orderBy(schema.prompts.position);
    if (prompts.length) {
      await db.insert(schema.prompts).values(prompts.map((x) => ({ reportId: childId, text: x.text, intent: x.intent, position: x.position, userEdited: x.userEdited })));
    }
  }
  const queued = await db
    .update(schema.reports)
    .set({ status: "queued", planState: carriedPlanState(parent.planState) })
    .where(and(eq(schema.reports.id, childId), eq(schema.reports.status, "draft")))
    .returning({ id: schema.reports.id });
  if (queued.length) {
    await track("agency_rerun", { kind: parent.kind, domain: parent.domain }, childId);
    await kick(childId);
  }
}

/* ---------- Trend between runs of one chain ---------- */

const pct = (c: { k: number; n: number }) => Math.round((c.k / c.n) * 100);

export type Trend = { before: number; now: number; points: number; clear: boolean; line: string };

/**
 * "Mentioned 12% → 19% · clear gain" / "Mentioned 12% → 13% · no clear change", from compareRuns (like-for-like
 * questions and engines; "clear" only when unlikely to be run-to-run noise). Null when there's nothing to compare. Pure.
 */
export function trendOf(before: RunLike, now: RunLike): Trend | null {
  const c = compareRuns(before, now);
  const o = c.overall;
  if (!o.before.n || !o.now.n) return null;
  const word = o.clear ? (o.points > 0 ? "clear gain" : "clear drop") : "no clear change";
  const b = pct(o.before);
  const n = pct(o.now);
  return { before: b, now: n, points: o.points, clear: o.clear, line: `Mentioned ${b}% → ${n}% · ${word}` };
}

/** Prompt and engine metrics of the given reports, enough for trendOf (not the whole metrics blob). */
export async function runMetrics(ids: string[]): Promise<Map<string, RunLike>> {
  const out = new Map<string, RunLike>();
  if (!ids.length) return out;
  const db = await getDb();
  const R = schema.reports;
  const rows = await db
    .select({ id: R.id, prompts: sql<RunLike["metrics"]["prompts"]>`${R.metrics}->'prompts'`, engines: sql<RunLike["metrics"]["engines"]>`${R.metrics}->'engines'` })
    .from(R)
    .where(inArray(R.id, ids));
  for (const r of rows) if (r.prompts) out.set(r.id, { metrics: { prompts: r.prompts ?? [], engines: r.engines ?? {} } });
  return out;
}
