import { describe, expect, it } from "vitest";
import { freeDetail, fullReportLabel, gatePlan, lockedFixCount } from "@/lib/plan-free";
import type { PlanTask } from "@/lib/plan";

const task = (id: string, detail = "Do the thing."): PlanTask => ({ id, group: "First 30 days", title: id, detail, due: new Date("2027-01-01"), meta: "High impact · Small effort" });

describe("free-check action plan", () => {
  const tasks = [task("fix:a"), task("fix:b"), task("fix:c"), task("fix:d"), task("fix:e"), task("post:0")];

  it("shows the top fixes in full and locks the rest without their how-to", () => {
    const g = gatePlan(tasks, "teaser", ["c", "a", "e", "b", "d"]);
    expect(g.filter((t) => !t.locked).map((t) => t.id)).toEqual(["fix:a", "fix:c", "fix:e"]);
    for (const t of g.filter((x) => x.locked)) expect(t.detail).toBe("");
  });

  it("leaves paid plans untouched", () => {
    const g = gatePlan(tasks, "pro", ["a"]);
    expect(g.every((t) => !t.locked && t.detail === "Do the thing.")).toBe(true);
  });

  it("never points free users at report sections or the Fix kit they don't have", () => {
    const samples = [
      "Start with the most-cited pages in the outreach list (section 5). Email the author with a short pitch (drafts in the Fix kit): what we do.",
      "Start with the review sites AI actually cited for you (section 5). For B2B software that is usually G2.",
      "Find the cited threads in section 5. Reply genuinely.",
      "Publish a clear facts page (draft in the Fix kit), make pricing explicit.",
      "Publish a fair comparison page (outline in the Fix kit): who each product is best for.",
      "Use the exact buyer questions in section 4 as headings (drafts in the Fix kit).",
    ];
    for (const s of samples) {
      const out = freeDetail(s);
      expect(out).not.toMatch(/section \d|Fix kit/i);
      expect(out).toMatch(/Pro Report/);
    }
    expect(freeDetail(samples[0])).toContain("the outreach list in the Pro Report");
    expect(freeDetail("If you add it, keep it short (snippet in the Fix kit).")).not.toMatch(/Fix kit/);
  });

  it("never names WhyThem's Pro Report on a white-label plan", () => {
    const label = fullReportLabel({ agencyName: "Acme" });
    expect(label).toBe("the full report");
    expect(fullReportLabel(null)).toBe("the Pro Report");
    const detailed = tasks.map((t, i) => ({ ...t, detail: ["Pitch the authors in the outreach list (section 5) (drafts in the Fix kit).", "Use the questions in section 4 (draft in the Fix kit)."][i % 2] }));
    const g = gatePlan(detailed, "teaser", ["a", "b", "c"], { label });
    expect(JSON.stringify(g)).not.toMatch(/Pro Report|Fix kit|section \d/);
    expect(g.find((t) => t.id === "fix:a")!.detail).toContain("the full report");
  });

  it("never locks or sells optional hygiene fixes (llms.txt, schema)", () => {
    const g = gatePlan(tasks, "teaser", ["a", "b", "c", "d", "e"], { optionalFixIds: ["e"] });
    expect(g.find((t) => t.id === "fix:e")!.locked).toBe(false);
    expect(g.find((t) => t.id === "fix:d")!.locked).toBe(true);
    const fixes = [
      { id: "a", tier: "A" },
      { id: "b", tier: "B" },
      { id: "c", tier: "C" },
      { id: "d", tier: "C" },
      { id: "schema", tier: "D" },
      { id: "llms-txt", tier: "D" },
    ];
    expect(lockedFixCount(fixes)).toBe(1);
    expect(lockedFixCount(fixes.slice(0, 3))).toBe(0);
  });
});
