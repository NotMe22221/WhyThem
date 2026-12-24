import { describe, expect, it } from "vitest";
import { RERUN_TASK_ID, buildPlan, carriedPlanState, openTaskCount, rerunTask, toCsv, toIcs, withRerunTask } from "@/lib/plan";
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
