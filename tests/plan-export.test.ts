/** Plan exports (.ics, .csv) go into shared calendars and team boards: they must never carry the owner's token. */
import { describe, expect, it, vi } from "vitest";
import type { ViewReport } from "@/lib/view";

const OWNER = "OWNER-token-aaaaaaaaaaaaaaaa";
const SHARE = "SHARE-token-bbbbbbbbbbbbbbbb";
const completedAt = new Date("2026-12-01T12:00:00Z");
const fix = (id: string, phase: 30 | 60 | 90) => ({ id, phase, title: `Fix ${id}`, why: "why", how: "how", impact: "High", effort: "Small", tier: "B", evidence: [] });
const view = {
  kind: "pro",
  domain: "acme.example",
  completedAt,
  createdAt: completedAt,
  planState: {},
  metrics: { site: { brandName: "Acme" } },
  fixes: [fix("robots-oai", 30), fix("faq", 30), fix("schema", 90)],
  fixkit: { contentPlan: [] },
} as unknown as ViewReport;
const row = { id: "r1", kind: "pro", status: "complete", metrics: {}, accessToken: OWNER, shareToken: SHARE, source: null, parentReportId: null, completedAt, createdAt: completedAt };

vi.mock("@/lib/reports", () => ({
  getReport: vi.fn(async () => row),
  ensureShareToken: vi.fn(async () => SHARE),
  reportAccess: (r: typeof row, t: string | null, s: string | null) => (t === r.accessToken ? "owner" : s === r.shareToken ? "viewer" : null),
}));
vi.mock("@/lib/view-load", () => ({ toView: () => view }));
vi.mock("@/lib/rerun", async (orig) => ({ ...(await orig<typeof import("@/lib/rerun")>()), rerunStatus: vi.fn(async () => ({ state: "available" })) }));

import { loadPlan } from "@/app/p/[id]/load";
import { RERUN_TASK_ID, toCsv, toIcs } from "@/lib/plan";

describe("plan exports", () => {
  it("the owner's page links the re-run button with the owner token", async () => {
    const p = (await loadPlan("r1", OWNER, null))!;
    expect(p.tasks.find((x) => x.id === RERUN_TASK_ID)!.detail).toContain(OWNER);
  });

  it("the owner's .ics and .csv carry the team link only, never the owner token", async () => {
    const p = (await loadPlan("r1", OWNER, null, { forExport: true }))!;
    expect(p.owner).toBe(true);
    const tasks = p.tasks.filter((x) => !x.locked);
    expect(tasks.some((x) => x.id === RERUN_TASK_ID)).toBe(true);
    const ics = toIcs(tasks, "Acme", p.teamUrl).replace(/\r\n /g, ""); // unfold long lines
    const csv = toCsv(tasks, p.state, p.teamUrl);
    for (const out of [ics, csv]) {
      expect(out).not.toContain(OWNER);
      expect(out).toContain(SHARE);
      expect(out).toContain("The report owner starts it");
    }
  });
});
