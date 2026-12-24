import { describe, expect, it } from "vitest";
import { RERUN_TASK_ID, buildPlan, carriedPlanState, firstFix, nextTask, openTaskCount, rerunTask, taskAnchor, toCsv, toIcs, weekTasks, withRerunTask } from "@/lib/plan";
import { overdueIds } from "@/components/PlanChecklist";
import { rerunEntitled, rerunWindow } from "@/lib/rerun";
import type { ViewReport } from "@/lib/view";

const D = 864e5;
const completedAt = new Date("2026-12-01T12:00:00Z");
const fix = (id: string, phase: 30 | 60 | 90) => ({ id, phase, title: `Fix ${id}`, why: "why", how: "how", impact: "High", effort: "Small", tier: "B", evidence: [] });
const report = {
  completedAt,
  createdAt: completedAt,
  fixes: [fix("robots-oai", 30), fix("faq", 30), fix("comparison-pages", 60), fix("schema", 90)],
  fixkit: { contentPlan: [{ week: 1, channel: "Blog", title: "Post", angle: "angle" }] },
} as unknown as ViewReport;

describe("plan carry-over to the re-run", () => {
  it("copies ticked fixes only: not unticked ones, and not content posts (numbered per run)", () => {
    expect(carriedPlanState({ "fix:faq": true, "fix:schema": false, "post:0": true, "rerun:run": true })).toEqual({ "fix:faq": true });
    expect(carriedPlanState(null)).toEqual({});
  });
  it("carried ids line up with the re-run's tasks because fix ids are stable", () => {
    const ids = new Set(buildPlan(report).map((t) => t.id));
    for (const k of Object.keys(carriedPlanState({ "fix:faq": true, "fix:robots-oai": true }))) expect(ids.has(k)).toBe(true);
  });
});

describe("re-run task", () => {
  const { until } = rerunWindow(completedAt);
  const tasks = buildPlan(report);
  const task = rerunTask(report, { reportUrl: "https://x/r/1?t=owner#rerun", until });

  it("is due around day 40, inside the day 7–60 window", () => {
    const day = Math.round((task.due.getTime() - completedAt.getTime()) / D);
    expect(day).toBeGreaterThanOrEqual(35);
    expect(day).toBeLessThanOrEqual(45);
    expect(task.due.getTime()).toBeLessThan(until.getTime());
    expect(task.id).toBe(RERUN_TASK_ID);
  });
  it("links the owner's report, and team links get no URL at all", () => {
    expect(task.detail).toContain("https://x/r/1?t=owner#rerun");
    const team = rerunTask(report, { reportUrl: null, until });
    expect(team.detail).not.toMatch(/https?:/);
  });
  it("is slotted into its group by due date, and tasks after day 60 are flagged", () => {
    const all = withRerunTask(tasks, task, until);
    expect(all).toHaveLength(tasks.length + 1);
    const i = all.findIndex((t) => t.id === RERUN_TASK_ID);
    expect(all[i].group).toBe("First 60 days");
    expect(all[i - 1].due.getTime()).toBeLessThanOrEqual(all[i].due.getTime());
    expect(all.find((t) => t.id === "fix:schema")?.afterRerun).toBe(true); // phase 90, day 61+
    expect(all.find((t) => t.id === "fix:faq")?.afterRerun).toBeUndefined();
  });
  it("shows up in the calendar and CSV exports, with the team link as the plan URL", () => {
    const all = withRerunTask(tasks, task, until);
    const ics = toIcs(all, "Acme", "https://x/p/1?s=team");
    expect(ics).toContain("Run your re-run");
    expect(ics).toContain("(after your re-run)");
    expect(ics.replace(/\r\n /g, "")).toContain("Plan: https://x/p/1?s=team");
    const csv = toCsv(all, { [RERUN_TASK_ID]: true }, "https://x/p/1?s=team");
    expect(csv).toContain("After your re-run");
    expect(csv).toContain("Plan: https://x/p/1?s=team");
    expect(csv).not.toContain("?t=team");
  });
});

describe("overdue tasks", () => {
  const t = (id: string, due: string, locked = false) => ({ id, due, locked });
  const now = Date.parse("2026-12-20T10:00:00Z");
  it("flags open tasks whose due day has passed, not done or locked ones, and not today's", () => {
    const ids = overdueIds(
      [t("a", "2026-12-10T09:00:00Z"), t("b", "2026-12-10T09:00:00Z"), t("c", "2026-12-10T09:00:00Z", true), t("d", "2026-12-20T09:00:00Z"), t("e", "2027-01-05T09:00:00Z")],
      { b: true },
      now,
    );
    expect([...ids]).toEqual(["a"]);
  });
});

describe("re-run entitlement", () => {
  it("Pro always, Snapshot only with the add-on, never re-runs or agency reports", () => {
    expect(rerunEntitled({ kind: "pro" }, [])).toBe(true);
    expect(rerunEntitled({ kind: "snapshot" }, [])).toBe(false);
    expect(rerunEntitled({ kind: "snapshot" }, ["rerun"])).toBe(true);
    expect(rerunEntitled({ kind: "pro", source: "rerun" }, [])).toBe(false);
    expect(rerunEntitled({ kind: "pro", agencyId: "a" }, [])).toBe(false);
    expect(rerunEntitled({ kind: "teaser" }, ["rerun"])).toBe(false);
    expect(rerunEntitled({ kind: "pro", source: "upgrade" }, [])).toBe(true); // an upgrade is a real Pro purchase
  });
});

describe("open task count (the Done-for-you offer)", () => {
  it("doesn't count the re-run task: Done-for-you can't run it for the owner", () => {
    const tasks = [{ id: "fix:faq" }, { id: "fix:schema" }, { id: RERUN_TASK_ID }];
    expect(openTaskCount(tasks, {})).toBe(2);
    expect(openTaskCount(tasks, { "fix:faq": true })).toBe(1);
    expect(openTaskCount(tasks, { "fix:faq": true, "fix:schema": true, [RERUN_TASK_ID]: false })).toBe(0);
  });
});

describe("plan task #1 (contract 6)", () => {
  it("is the first 30-day fix, whatever order the fixes come in", () => {
    const r = { ...report, fixes: [fix("comparison-pages", 60), fix("schema", 90), fix("faq", 30), fix("robots-oai", 30)] } as unknown as ViewReport;
    const plan = buildPlan(r);
    expect(plan[0].id).toBe("fix:faq");
    expect(plan[0].id).toBe(`fix:${firstFix(r.fixes)!.id}`);
    expect(plan[0].group).toBe("First 30 days");
  });
  it("falls back to the first fix when there's no 30-day fix, and that fix leads the first 30 days", () => {
    const r = { ...report, fixes: [fix("schema", 90), fix("comparison-pages", 60)] } as unknown as ViewReport;
    const plan = buildPlan(r);
    expect(plan[0].id).toBe("fix:schema");
    expect(plan[0].group).toBe("First 30 days");
    expect(plan.filter((t) => t.id.startsWith("fix:")).map((t) => t.id)).toEqual(["fix:schema", "fix:comparison-pages"]);
  });
  it("stays first after the re-run task is slotted in", () => {
    const { until } = rerunWindow(completedAt);
    const all = withRerunTask(buildPlan(report), rerunTask(report, { reportUrl: null, until }), until);
    expect(all[0].id).toBe("fix:robots-oai");
  });
});

describe("task anchors (contract 5)", () => {
  it("replace ':' with '-' and keep the rest", () => {
    expect(taskAnchor("fix:robots-oai")).toBe("task-fix-robots-oai");
    expect(taskAnchor("post:3")).toBe("task-post-3");
    expect(taskAnchor(RERUN_TASK_ID)).toBe("task-rerun-run");
  });
});

describe("this week", () => {
  const now = Date.parse("2026-12-20T10:00:00Z");
  const t = (id: string, due: string, locked = false) => ({ id, due, locked });
  const tasks = [
    t("fix:later", "2027-01-20T09:00:00Z"),
    t("fix:soon", "2026-12-24T09:00:00Z"),
    t("fix:old", "2026-12-05T09:00:00Z"),
    t("fix:late", "2026-12-15T09:00:00Z"),
    t("fix:locked", "2026-12-21T09:00:00Z", true),
    t(RERUN_TASK_ID, "2026-12-22T09:00:00Z"),
    t("fix:today", "2026-12-20T09:00:00Z"),
    t("fix:edge", "2026-12-28T09:00:00Z"),
  ];
  it("lists overdue tasks first (oldest first), then those due within 7 days, never locked or the re-run task", () => {
    const w = weekTasks(tasks, {}, now);
    expect(w.map((x) => x.id)).toEqual(["fix:old", "fix:late", "fix:today", "fix:soon"]);
    expect(w.map((x) => x.overdue)).toEqual([true, true, false, false]);
  });
  it("leaves out done tasks, and is empty once everything due is done", () => {
    expect(weekTasks(tasks, { "fix:old": true }, now).map((x) => x.id)).toEqual(["fix:late", "fix:today", "fix:soon"]);
    expect(weekTasks(tasks, { "fix:old": true, "fix:late": true, "fix:today": true, "fix:soon": true }, now)).toEqual([]);
  });
  it("names the next open task when nothing is due this week", () => {
    expect(nextTask(tasks, { "fix:old": true, "fix:late": true, "fix:today": true, "fix:soon": true })?.id).toBe("fix:edge");
    expect(nextTask([t("fix:a", "2026-12-01T00:00:00Z")], { "fix:a": true })).toBeNull();
  });
});
