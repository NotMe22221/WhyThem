import { buildPlan, type PlanTask } from "@/lib/plan";
import type { ViewReport } from "@/lib/view";

/** How many fixes a free check shows in full: the same "Top fixes" the free result page lists. */
export const FREE_FIXES = 3;

export type GatedTask = PlanTask & { locked: boolean };

/**
 * The how-to text is written for the full report ("section 5", "drafts in the Fix kit"). A free check has none of
 * those, so point to where they really are instead of to sections the reader can't see.
 */
export function freeDetail(detail: string): string {
  return detail
    .replace(/\((?:drafts?|outline) in the Fix kit\)/gi, "(drafted for you in the Pro Report)")
    .replace(/the outreach list \(section \d+\)/gi, "the Pro Report's outreach list")
    .replace(/\s*\(section \d+\)/gi, " (listed in the Pro Report)")
    .replace(/\bin section \d+\b/gi, "in the Pro Report");
}

/**
 * Free-check plans: the top fixes in full (with how-to), the rest as titles only and marked locked.
 * Paid reports get every task unchanged. `topFixIds` are the fix ids the free result page shows.
 */
export function gatePlan(tasks: PlanTask[], kind: string, topFixIds: string[]): GatedTask[] {
  if (kind !== "teaser") return tasks.map((t) => ({ ...t, locked: false }));
  const free = new Set(topFixIds.slice(0, FREE_FIXES).map((id) => `fix:${id}`));
  return tasks.map((t) => (free.has(t.id) ? { ...t, detail: freeDetail(t.detail), locked: false } : { ...t, detail: "", locked: true }));
}

/** The tasks a plan export (calendar, CSV) should contain: only the ones this report actually explains. */
export function planTasks(v: ViewReport): PlanTask[] {
  return gatePlan(buildPlan(v), v.kind, v.fixes.map((f) => f.id))
    .filter((t) => !t.locked)
    .map((t) => ({ id: t.id, group: t.group, title: t.title, detail: t.detail, due: t.due, meta: t.meta }));
}
