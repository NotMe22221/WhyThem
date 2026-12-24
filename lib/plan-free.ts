import { buildPlan, type PlanTask } from "@/lib/plan";
import type { ViewReport } from "@/lib/view";

/** How many fixes a free check shows in full: the same "Top fixes" the free result page lists. */
export const FREE_FIXES = 3;

export type GatedTask = PlanTask & { locked: boolean };

/**
 * What a free-check plan calls the paid report. White-label checks are sent by an agency to its prospect, who can't
 * buy WhyThem's tiers from that agency, so they never see WhyThem's product name.
 */
export function fullReportLabel(whiteLabel: unknown): string {
  return whiteLabel ? "the full report" : "the Pro Report";
}

/**
 * The how-to text is written for the full report ("section 5", "drafts in the Fix kit"). A free check has none of
 * those, so point to where they really are instead of to sections the reader can't see.
 */
export function freeDetail(detail: string, label = fullReportLabel(null)): string {
  return detail
    .replace(/\((?:drafts?|outline|snippet) in the Fix kit\)/gi, `(drafted for you in ${label})`)
    .replace(/the outreach list \(section \d+\)/gi, `the outreach list in ${label}`)
    .replace(/\s*\(section \d+\)/gi, ` (listed in ${label})`)
    .replace(/\bin section \d+\b/gi, `in ${label}`);
}

/** How many of a free check's fixes are locked (not in the top FREE_FIXES, and not optional tier-D hygiene). */
export function lockedFixCount(fixes: { id: string; tier: string }[]): number {
  return fixes.slice(FREE_FIXES).filter((f) => f.tier !== "D").length;
}

export type GateOptions = {
  /** Wording for the paid report in rewritten how-to text (see fullReportLabel). */
  label?: string;
  /**
   * Fix ids that are optional hygiene (tier D: llms.txt, schema, ...). They're never locked or sold as a reason to
   * pay: a free plan shows them in full, like the top fixes.
   */
  optionalFixIds?: string[];
};

/**
 * Free-check plans: the top fixes in full (with how-to), the rest as titles only and marked locked.
 * Paid reports get every task unchanged. `topFixIds` are the fix ids the free result page shows.
 */
export function gatePlan(tasks: PlanTask[], kind: string, topFixIds: string[], opts: GateOptions = {}): GatedTask[] {
  if (kind !== "teaser") return tasks.map((t) => ({ ...t, locked: false }));
  const label = opts.label ?? fullReportLabel(null);
  const free = new Set([...topFixIds.slice(0, FREE_FIXES), ...(opts.optionalFixIds ?? [])].map((id) => `fix:${id}`));
  return tasks.map((t) => (free.has(t.id) ? { ...t, detail: freeDetail(t.detail, label), locked: false } : { ...t, detail: "", locked: true }));
}

/** gatePlan for a report: the fix order, optional fixes and white-label wording all come from the report itself. */
export function gateReportPlan(v: ViewReport): GatedTask[] {
  return gatePlan(
    buildPlan(v),
    v.kind,
    v.fixes.map((f) => f.id),
    { label: fullReportLabel(v.whiteLabel), optionalFixIds: v.fixes.filter((f) => f.tier === "D").map((f) => f.id) },
  );
}

/** The tasks a plan export (calendar, CSV) should contain: only the ones this report actually explains. */
export function planTasks(v: ViewReport): PlanTask[] {
  return gateReportPlan(v)
    .filter((t) => !t.locked)
    .map((t) => ({ id: t.id, group: t.group, title: t.title, detail: t.detail, due: t.due, meta: t.meta }));
}
