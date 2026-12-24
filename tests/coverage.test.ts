import { describe, expect, it } from "vitest";
import { coverageSentence, engineCoverage, withCoverage, withLegacyCoverage } from "@/lib/analysis/coverage";
import type { EngineMetrics } from "@/lib/analysis/scoring";

const em = (engine: string, over: Partial<EngineMetrics> = {}): EngineMetrics => ({
  engine,
  answers: 10,
  mentionRate: 0.4,
  ci: [0.2, 0.6],
  recRate: 0.3,
  citationRate: 0.1,
  top3WhenMentioned: 1,
  sentiment: 0.5,
  available: true,
  noResultCount: 0,
  ...over,
});

describe("engine coverage", () => {
  const engines = {
    chatgpt_app: em("chatgpt_app"),
    gemini_app: em("gemini_app", { mentionRate: 0 }),
    google_aio: em("google_aio", { available: false, answers: 0, mentionRate: 0 }),
    web_answer: em("web_answer", { answers: 0, mentionRate: 0, noResultCount: 4 }),
  };

  it("passes only engines with answers to the summary, keeping real 0% rates", () => {
    const c = engineCoverage(engines);
    expect(c.mentionRates).toEqual({ "ChatGPT (app)": "40%", "Gemini (app)": "0%" });
    expect(c.unavailable).toEqual(["Google AI Overviews"]);
    expect(c.noAnswer).toEqual(["Live web answer (Context.dev)"]);
  });

  it("writes a deterministic sentence instead of 0%", () => {
    const s = coverageSentence(engines);
    expect(s).toContain("Google AI Overviews was unavailable during this run");
    expect(s).toContain("Live web answer (Context.dev) returned no answer");
    expect(s).not.toMatch(/0%/);
  });

  it("joins several engines and is empty when every engine answered", () => {
    expect(coverageSentence({ a: em("claude_api", { available: false, answers: 0 }), b: em("perplexity_api", { available: false, answers: 0 }) })).toBe(
      "Claude (API) and Perplexity (API) were unavailable during this run, so they are not counted in these numbers.",
    );
    expect(coverageSentence({ a: em("chatgpt_app") })).toBe("");
  });

  it("appends once", () => {
    const once = withCoverage("Summary.", engines);
    expect(withCoverage(once, engines)).toBe(once);
    expect(withCoverage("Summary.", { a: em("chatgpt_app") })).toBe("Summary.");
  });

  it("leaves legacy summaries that already name a no-data engine alone (no contradiction)", () => {
    const legacy = "Acme is mentioned 40% in ChatGPT and 0% in Gemini, Google AI Overviews, and live web answers.";
    expect(withLegacyCoverage(legacy, engines)).toBe(legacy);
    // Bare-name match, case-insensitive: "live web answers" vs "Live web answer (Context.dev)".
    const onlyWeb = { chatgpt_app: em("chatgpt_app"), web_answer: em("web_answer", { answers: 0, mentionRate: 0 }) };
    expect(withLegacyCoverage("Acme gets 0% in live web answers.", onlyWeb)).toBe("Acme gets 0% in live web answers.");
    expect(withLegacyCoverage("Nothing in AI Overviews yet.", engines)).toBe("Nothing in AI Overviews yet.");
  });

  it("still adds the sentence to legacy summaries that don't name the engine, once", () => {
    const out = withLegacyCoverage("Acme is mentioned 40% in ChatGPT.", engines);
    expect(out).toBe(`Acme is mentioned 40% in ChatGPT. ${coverageSentence(engines)}`);
    expect(withLegacyCoverage(out, engines)).toBe(out);
    expect(withLegacyCoverage("Summary.", { a: em("chatgpt_app") })).toBe("Summary.");
  });
});
