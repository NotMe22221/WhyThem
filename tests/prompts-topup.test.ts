import { beforeEach, describe, expect, it, vi } from "vitest";

let llmPrompts: { text: string; intent: string }[] | null = null;
vi.mock("@/lib/llm", () => ({ structured: vi.fn(async () => (llmPrompts ? { prompts: llmPrompts } : null)) }));

import { fillPrompts, generatePrompts, intentMix, templatePrompts, uniquePrompts } from "@/lib/pipeline/prompts";
import { fixkitRetryDue, FIXKIT_MAX_RETRIES, PRESETS, runningMessage } from "@/lib/pipeline/presets";

const profile = (over: Record<string, unknown> = {}) =>
  ({
    brandName: "Acme",
    oneLiner: "",
    category: "CRM software",
    subcategories: [],
    icps: ["small sales teams", "agencies", "B2B startups"],
    useCases: ["pipeline tracking", "email follow-ups", "forecasting"],
    isLocalBusiness: false,
    serviceArea: null,
    ...over,
  }) as never;
const comps = (n: number) => ["Northwind", "Globex", "Initech", "Hooli"].slice(0, n).map((name) => ({ key: name.toLowerCase(), name, domain: `${name.toLowerCase()}.com` }));
const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

const profiles = [
  ["B2B software, 4 competitors", profile(), comps(4)],
  ["no ICPs or use cases, 1 competitor", profile({ icps: [], useCases: [], category: "email marketing tool" }), comps(1)],
  ["local business, plural category, no competitors", profile({ category: "plumbing services", isLocalBusiness: true, serviceArea: "Austin, TX", icps: ["homeowners"], useCases: [] }), comps(0)],
] as const;

describe("templatePrompts", () => {
  for (const [name, p, c] of profiles) {
    it(`gives 50 distinct questions (${name})`, () => {
      const out = templatePrompts(p, c, 50);
      expect(out).toHaveLength(50);
      expect(new Set(out.map((x) => norm(x.text))).size).toBe(50);
      expect(out.filter((x) => x.intent === "branded").length).toBeGreaterThanOrEqual(1);
      // Unbranded questions never name the brand.
      expect(out.filter((x) => x.intent !== "branded").some((x) => /acme/i.test(x.text))).toBe(false);
    });
  }
  it("still gives the Snapshot and teaser counts", () => {
    expect(templatePrompts(profile(), comps(2), PRESETS.snapshot.promptCount)).toHaveLength(30);
    expect(templatePrompts(profile(), comps(2), 5)).toHaveLength(5);
  });
  it("follows the intent mix when there are enough combinations", () => {
    const out = templatePrompts(profile(), comps(4), 50);
    const mix = intentMix(50);
    for (const k of ["comparison", "pricing", "problem", "branded"] as const) expect(out.filter((x) => x.intent === k)).toHaveLength(mix[k]);
  });
});

describe("generatePrompts always reaches the count", () => {
  beforeEach(() => {
    llmPrompts = null;
  });
  it("falls back to templates with no model", async () => {
    expect(await generatePrompts(profile(), comps(3), 50, "r")).toHaveLength(50);
  });
  it("tops up a short or repetitive model answer to 50 distinct questions", async () => {
    llmPrompts = [
      ...Array.from({ length: 40 }, (_, i) => ({ text: `Best CRM for team type ${i}?`, intent: "recommendation" })),
      { text: "Best CRM for team type 1?", intent: "recommendation" },
      { text: "best crm for team type 2", intent: "recommendation" },
      { text: "Is Acme good for agencies?", intent: "recommendation" }, // leaks the brand in an unbranded question: dropped
    ];
    const out = await generatePrompts(profile(), comps(3), 50, "r");
    expect(out).toHaveLength(50);
    expect(new Set(out.map((x) => norm(x.text))).size).toBe(50);
    expect(out.slice(0, 40).map((x) => x.text)).toEqual(llmPrompts.slice(0, 40).map((x) => x.text));
  });
});

describe("fillPrompts (edited questions)", () => {
  it("keeps the buyer's questions in order and adds only new ones", () => {
    const have = [{ text: "My own question?" }, { text: "Another one" }];
    const out = fillPrompts(have, [{ text: "my own question" }, { text: "New A" }, { text: "New B" }, { text: "New C" }], 4);
    expect(out.map((x) => x.text)).toEqual(["My own question?", "Another one", "New A", "New B"]);
  });
  it("uniquePrompts ignores case and punctuation", () => {
    expect(uniquePrompts([{ text: "Best CRM?" }, { text: "best crm" }, { text: "Other" }])).toHaveLength(2);
  });
});

describe("progress copy and fix-kit retry schedule", () => {
  it("says questions, engines and answers separately", () => {
    expect(runningMessage(50, 6, 318)).toBe("Asking 50 questions on 6 engines (318 answers in total)…");
    expect(runningMessage(1, 1, 1)).toBe("Asking 1 question on 1 engine (1 answer in total)…");
  });
  it("retries a missing fix kit 3 times within about 6 hours, then stops", () => {
    const done = new Date("2026-12-24T10:00:00Z");
    const at = (min: number) => new Date(done.getTime() + min * 60_000);
    expect(fixkitRetryDue(0, done, at(5))).toBe(false);
    expect(fixkitRetryDue(0, done, at(25))).toBe(true);
    expect(fixkitRetryDue(1, done, at(60))).toBe(false);
    expect(fixkitRetryDue(1, done, at(125))).toBe(true);
    expect(fixkitRetryDue(2, done, at(365))).toBe(true);
    expect(fixkitRetryDue(FIXKIT_MAX_RETRIES, done, at(10_000))).toBe(false);
  });
});
