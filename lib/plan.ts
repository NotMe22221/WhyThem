import type { ViewReport } from "@/lib/view";

export type PlanTask = {
  id: string;
  /** Due after the re-run window closes (only set when the report has a re-run to come). */
  afterRerun?: boolean;
  group: string; // "First 30 days" | "Content plan · Week 2" …
  title: string;
  detail: string;
  due: Date;
  meta: string; // "High impact · Small effort" or "LinkedIn"
};

const DAY = 864e5;

/**
 * The fix the plan starts with (contract 6, shared with the report's "Start here" block and the summary's
 * "Start with:" line): the first 30-day fix, or the first fix when there is none. Pure.
 */
export function firstFix<F extends { phase: number }>(fixes: readonly F[]): F | undefined {
  return fixes.find((f) => f.phase === 30) ?? fixes[0];
}

/** The id of a task's row on /p (contract 5): "fix:faq" → "task-fix-faq", so links can go straight to it. */
export const taskAnchor = (taskId: string) => `task-${taskId.replace(/:/g, "-")}`;

/** Turn a report's fixes and content plan into dated tasks. Dates start from when the report was delivered. */
export function buildPlan(r: ViewReport): PlanTask[] {
  const start = new Date(r.completedAt ?? r.createdAt);
  start.setHours(9, 0, 0, 0);
  const tasks: PlanTask[] = [];
  // Task #1 is always firstFix(): when a report has no 30-day fix, its first fix leads the first 30 days.
  const first = firstFix(r.fixes);
  const phaseOf = (f: (typeof r.fixes)[number]) => (f === first ? 30 : f.phase);
  for (const phase of [30, 60, 90] as const) {
    const list = r.fixes.filter((f) => phaseOf(f) === phase);
    const from = phase === 30 ? 2 : phase === 60 ? 31 : 61;
    const span = 26;
    list.forEach((f, i) => {
      tasks.push({
        id: `fix:${f.id}`,
        group: `First ${phase} days`,
        title: f.title,
        detail: `${f.why}\n\n${f.how}`,
        due: new Date(start.getTime() + (from + Math.round((span * i) / Math.max(1, list.length))) * DAY),
        meta: `${f.impact} impact · ${f.effort} effort`,
      });
    });
  }
  (r.fixkit?.contentPlan ?? []).forEach((c, i) => {
    tasks.push({
      id: `post:${i}`,
      group: `Content plan · Week ${c.week}`,
      title: `${c.channel}: ${c.title}`,
      detail: `${c.angle}${c.question ? `\n\nTargets the buyer question: "${c.question}"` : ""}`,
      due: new Date(start.getTime() + ((c.week - 1) * 7 + 1 + (i % 3) * 2) * DAY),
      meta: c.channel,
    });
  });
  return tasks;
}

/** When the included re-run opens and closes, in days after delivery (mirrors lib/rerun.ts, which reads the env override). */
export const RERUN_TASK_DAY = 40;

export const RERUN_TASK_ID = "rerun:run";

/**
 * The "Run your re-run" task: about day 40, after the first month's fixes have had time to be picked up, and well
 * inside the day 7–60 window. `reportUrl` is where the button is (the owner's report); team links get no URL.
 */
export function rerunTask(r: Pick<ViewReport, "completedAt" | "createdAt">, opts: { reportUrl?: string | null; until: Date }): PlanTask {
  const start = new Date(r.completedAt ?? r.createdAt);
  start.setHours(9, 0, 0, 0);
  const due = new Date(Math.min(start.getTime() + RERUN_TASK_DAY * DAY, opts.until.getTime() - DAY));
  const closes = opts.until.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  const where = opts.reportUrl ? `Open your report and press "Run my re-run": ${opts.reportUrl}` : "The report owner starts it from their report (the button is in the link we emailed them).";
  return {
    id: RERUN_TASK_ID,
    group: "First 60 days",
    title: "Run your re-run and see what changed",
    detail: `Ask the same questions again on the same engines and compare with this report. Best once you've shipped at least one fix. The re-run closes on ${closes}.\n\n${where}`,
    due,
    meta: "Included re-run",
  };
}

/** A task is overdue once its due day has passed (a task due today isn't overdue until tomorrow). Pure. */
export const isOverdue = (due: Date | string | number, now: number) => new Date(due).getTime() + DAY <= now;

/**
 * "This week" on the plan page and the weekly digest: open tasks that are overdue (oldest first), then those due in
 * the next `days` days (soonest first). Never locked tasks or the re-run task (only the owner can start that, and
 * the plan page links it separately). Pure.
 */
export function weekTasks<T extends { id: string; due: Date | string; locked?: boolean }>(
  tasks: readonly T[],
  state: Record<string, boolean>,
  now: number,
  days = 7,
): (T & { overdue: boolean })[] {
  const t = (x: T) => new Date(x.due).getTime();
  return tasks
    .filter((x) => !x.locked && x.id !== RERUN_TASK_ID && !state[x.id] && t(x) <= now + days * DAY)
    .map((x) => ({ ...x, overdue: isOverdue(x.due, now) }))
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || t(a) - t(b));
}

/** The next open task after this week's (for "Nothing due this week. Next up: …"). Pure. */
export function nextTask<T extends { id: string; due: Date | string; locked?: boolean }>(tasks: readonly T[], state: Record<string, boolean>): T | null {
  return [...tasks].filter((x) => !x.locked && x.id !== RERUN_TASK_ID && !state[x.id]).sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime())[0] ?? null;
}

/** Open work a person could hand over: unticked tasks, not counting the re-run (only the owner can press that). */
export function openTaskCount(tasks: Pick<PlanTask, "id">[], state: Record<string, boolean>) {
  return tasks.filter((x) => x.id !== RERUN_TASK_ID && !state[x.id]).length;
}

/** Insert the re-run task into its group, in due-date order, and flag tasks due after the window closes. */
export function withRerunTask<T extends PlanTask>(tasks: T[], task: T, until: Date): T[] {
  const out = tasks.map((t) => (t.due.getTime() > until.getTime() ? { ...t, afterRerun: true } : t));
  let at = out.findIndex((t) => t.group === task.group && t.due.getTime() > task.due.getTime());
  if (at < 0) {
    const lastInGroup = out.map((t) => t.group).lastIndexOf(task.group);
    at = lastInGroup >= 0 ? lastInGroup + 1 : out.findIndex((t) => t.due.getTime() > task.due.getTime());
  }
  out.splice(at < 0 ? out.length : at, 0, task);
  return out;
}

/**
 * Ticks to copy from a report onto its re-run: completed fixes (their ids are stable across runs). Content-plan posts
 * are numbered per run, so post:3 in the re-run is a different post and isn't carried. Unticked tasks aren't copied.
 */
export function carriedPlanState(parent: Record<string, boolean> | null | undefined): Record<string, boolean> {
  return Object.fromEntries(Object.entries(parent ?? {}).filter(([k, v]) => v === true && /^fix:[\w.-]+$/.test(k)));
}

/** iCalendar file: one all-day event per task (works with Google Calendar, Outlook, Apple Calendar). */
export function toIcs(tasks: PlanTask[], name: string, url: string) {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const d = (x: Date) => x.toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const fold = (line: string) => line.match(/.{1,73}/g)!.join("\r\n ");
  const events = tasks.map((t) => {
    const end = new Date(t.due.getTime() + DAY);
    return [
      "BEGIN:VEVENT",
      `UID:${t.id.replace(/[^a-z0-9:-]/gi, "")}-${d(t.due)}@whythem`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(t.due)}`,
      `DTEND;VALUE=DATE:${d(end)}`,
      fold(`SUMMARY:${esc(`[AI visibility] ${t.title}${t.afterRerun ? " (after your re-run)" : ""}`)}`),
      fold(`DESCRIPTION:${esc(`${t.meta}\n\n${t.detail}\n\nPlan: ${url}`)}`),
      "END:VEVENT",
    ].join("\r\n");
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//WhyThem//Action plan//EN", "CALSCALE:GREGORIAN", fold(`X-WR-CALNAME:${esc(`${name} AI visibility plan`)}`), ...events, "END:VCALENDAR", ""].join("\r\n");
}

/** CSV with the columns Notion, Trello (via CSV import) and Asana recognise. */
export function toCsv(tasks: PlanTask[], state: Record<string, boolean>, url?: string) {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = tasks.map((t) => [q(t.title), q(t.group), t.due.toISOString().slice(0, 10), q(t.afterRerun ? `${t.meta} · After your re-run` : t.meta), q(url ? `${t.detail}\n\nPlan: ${url}` : t.detail), state[t.id] ? "Done" : "To do"].join(","));
  return ["Name,Section,Due Date,Tags,Description,Status", ...rows].join("\r\n");
}
