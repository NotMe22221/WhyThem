import { describe, expect, it } from "vitest";
import { change, compareRuns, isClearChange, normQuestion, scopeLine, zScore, type RunLike } from "@/lib/compare";

const q = (text: string, perEngine: Record<string, [number, number]>) => ({
  text,
  perEngine: Object.fromEntries(Object.entries(perEngine).map(([e, [mentioned, total]]) => [e, { mentioned, total, noResult: 0 }])),
});
const run = (prompts: ReturnType<typeof q>[], engines: Record<string, { answers: number; citationRate: number }> = {}): RunLike => ({ metrics: { prompts, engines } });

describe("chance test", () => {
  it("treats small moves as normal variation and big ones as clear", () => {
    expect(isClearChange({ k: 5, n: 18 }, { k: 6, n: 18 })).toBe(false);
    expect(isClearChange({ k: 0, n: 18 }, { k: 8, n: 18 })).toBe(true);
    expect(isClearChange({ k: 40, n: 300 }, { k: 70, n: 300 })).toBe(true);
    expect(isClearChange({ k: 40, n: 300 }, { k: 44, n: 300 })).toBe(false);
  });
  it("never calls a change clear without answers on both sides or with equal rates", () => {
    expect(isClearChange({ k: 0, n: 0 }, { k: 5, n: 5 })).toBe(false);
    expect(isClearChange({ k: 3, n: 6 }, { k: 6, n: 12 })).toBe(false);
    expect(zScore({ k: 0, n: 10 }, { k: 0, n: 10 })).toBe(0);
  });
  it("reports points from the rounded percentages", () => {
    expect(change({ k: 42, n: 100 }, { k: 40, n: 100 }).points).toBe(-2);
    expect(change({ k: 1, n: 3 }, { k: 2, n: 3 }).points).toBe(34); // 33% → 67%
  });
});

describe("compareRuns", () => {
  it("only compares questions asked in both runs, on engines that answered both times", () => {
    const before = run([
      q("Best CRM for startups?", { chatgpt_app: [0, 3], perplexity_api: [1, 3], claude_api: [0, 1] }),
      q("Dropped question", { chatgpt_app: [3, 3] }),
    ]);
    const now = run([
      q("best crm for startups", { chatgpt_app: [1, 3], perplexity_api: [2, 3], gemini_app: [3, 3] }),
      q("Brand new question", { chatgpt_app: [3, 3] }),
    ]);
    const c = compareRuns(before, now);
    expect(c.questions).toBe(1);
    expect(c.engines).toEqual(["chatgpt_app", "perplexity_api"]); // claude only before, gemini only now
    expect(c.overall.before).toEqual({ k: 1, n: 6 });
    expect(c.overall.now).toEqual({ k: 3, n: 6 });
    expect(scopeLine(c)).toBe("Compared on the 1 question and 2 engines both runs answered.");
  });

  it("matches questions despite case, curly quotes and trailing punctuation", () => {
    expect(normQuestion("What’s the best tool?  ")).toBe(normQuestion("what's the  best tool"));
  });

  it("says 'no clear change yet' when every move is within normal variation", () => {
    const qs = (k: number) => Array.from({ length: 10 }, (_, i) => q(`Question ${i}`, { chatgpt_app: [i < k ? 1 : 0, 3], perplexity_api: [1, 3] }));
    const c = compareRuns(run(qs(3)), run(qs(4)));
    expect(c.overall.clear).toBe(false);
    expect(c.verdict).toBe("Overall: no clear change yet. Every engine moved within normal run-to-run variation.");
    expect(c.headline).toBe("no clear change yet");
  });

  it("names clear gains per engine with their point change", () => {
    const before = Array.from({ length: 10 }, (_, i) => q(`Q${i}`, { chatgpt_app: [1, 3], perplexity_api: [0, 3] }));
    const now = Array.from({ length: 10 }, (_, i) => q(`Q${i}`, { chatgpt_app: [1, 3], perplexity_api: [2, 3] }));
    const c = compareRuns(run(before), run(now));
    expect(c.perEngine.perplexity_api.clear).toBe(true);
    expect(c.perEngine.perplexity_api.points).toBe(67);
    expect(c.perEngine.chatgpt_app.clear).toBe(false);
    expect(c.verdict).toContain("Clear gains on Perplexity (+67).");
    expect(c.headline).toBe("clear gains on Perplexity");
  });

  it("lists questions mentioned more and less, biggest moves first", () => {
    const before = run([q("A", { chatgpt_app: [0, 3] }), q("B", { chatgpt_app: [3, 3] }), q("C", { chatgpt_app: [1, 3] }), q("D", { chatgpt_app: [1, 3] })]);
    const now = run([q("A", { chatgpt_app: [3, 3] }), q("B", { chatgpt_app: [2, 3] }), q("C", { chatgpt_app: [2, 3] }), q("D", { chatgpt_app: [1, 3] })]);
    const c = compareRuns(before, now);
    expect(c.more.map((x) => x.text)).toEqual(["A", "C"]);
    expect(c.less.map((x) => x.text)).toEqual(["B"]);
  });

  it("rebuilds own-site citation counts from the stored per-engine rates", () => {
    const p = [q("A", { chatgpt_app: [1, 3], perplexity_api: [1, 3] })];
    const c = compareRuns(
      run(p, { chatgpt_app: { answers: 100, citationRate: 0.05 }, perplexity_api: { answers: 100, citationRate: 0.15 } }),
      run(p, { chatgpt_app: { answers: 100, citationRate: 0.2 }, perplexity_api: { answers: 100, citationRate: 0.3 } }),
    );
    expect(c.ownCitations?.before).toEqual({ k: 20, n: 200 });
    expect(c.ownCitations?.now).toEqual({ k: 50, n: 200 });
    expect(c.ownCitations?.clear).toBe(true);
  });

  it("copes with old reports that have no question table", () => {
    const c = compareRuns({ metrics: {} }, { metrics: {} });
    expect(c.questions).toBe(0);
    expect(c.verdict).toBe("Overall: nothing to compare yet.");
    expect(c.ownCitations).toBeNull();
  });
});
