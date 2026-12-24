import "server-only";
import { ensureShareToken, getReport, reportAccess, type Access } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { gateReportPlan, type GatedTask } from "@/lib/plan-free";
import { RERUN_TASK_ID, carriedPlanState, rerunTask, withRerunTask } from "@/lib/plan";
import { rerunStatus, rerunWindow } from "@/lib/rerun";
import { appUrl } from "@/lib/env";

export type PlanItem = GatedTask & { carried?: boolean };

/**
 * Everything the plan page and its exports (.ics, .csv) need, for the owner (?t=) or a team link (?s=).
 * Null when the link is wrong or the report isn't ready. Pass `forExport` for the .ics and .csv files: they end up in
 * shared calendars and team boards, so they carry the team link only, never the owner's token.
 */
export async function loadPlan(id: string, t: string | null, s: string | null, opts: { forExport?: boolean } = {}) {
  const r = await getReport(id);
  const access: Access | null = r ? reportAccess(r, t, s) : null;
  if (!r || !access || r.status !== "complete" || !r.metrics) return null;
  const owner = access === "owner";
  const token = owner ? t! : s!;
  const tokenParam: "t" | "s" = owner ? "t" : "s";
  const v = toView(r);
  const teamUrl = `${appUrl}/p/${id}?s=${encodeURIComponent(await ensureShareToken(r))}`;

  // A re-run's plan starts with the fixes ticked off on the original report (copied when the re-run started).
  const parent = r.source === "rerun" && r.parentReportId ? await getReport(r.parentReportId) : null;
  const carried = new Set(Object.keys(carriedPlanState(parent?.planState)));
  const rerun = v.kind === "teaser" ? ({ state: "none" } as const) : await rerunStatus(r);
  const state: Record<string, boolean> = { ...v.planState };
  let tasks: PlanItem[] = gateReportPlan(v);
  if (rerun.state === "early" || rerun.state === "available" || rerun.state === "used") {
    const { until } = rerunWindow(r.completedAt ?? r.createdAt);
    // Only the owner's page gets the link with the re-run button; team links and exports never carry the owner's token.
    const reportUrl = owner && !opts.forExport ? `${appUrl}/r/${id}?t=${encodeURIComponent(t!)}#rerun` : null;
    tasks = withRerunTask(tasks, { ...rerunTask(v, { reportUrl, until }), locked: false }, until);
    if (rerun.state === "used") state[RERUN_TASK_ID] = true;
  }
  if (carried.size) tasks = tasks.map((x) => (carried.has(x.id) && state[x.id] ? { ...x, carried: true } : x));
  return { r, v, owner, token, tokenParam, teamUrl, tasks, state, carried: carried.size > 0, rerun };
}
