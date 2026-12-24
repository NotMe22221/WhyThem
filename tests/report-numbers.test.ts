import { describe, expect, it } from "vitest";
import { computeMetrics, type ExtractedAnswer } from "@/lib/analysis/scoring";
import {
  answerRow,
  answersLink,
  brandSpans,
  brandedSentence,
  brandsIn,
  dfyOfferState,
  factCheckCopy,
  headlineNumbers,
  headlineSentence,
  pitchFor,
  reportExtras,
  scoreParts,
  sortEngines,
  tallyAnswers,
  trackedBrands,
  withStoredTarget,
  type AnswerRow,
} from "@/lib/report-numbers";
import { isInAppBrowser } from "@/components/report/PrintButton";
import type { StoredMetrics } from "@/lib/view";

const brands = [
  { key: "target", name: "Acme", domain: "acme.io", isTarget: true },
  { key: "lovable", name: "Lovable", domain: "lovable.dev" },
  { key: "bolt", name: "Bolt", domain: "bolt.new" },
];

const ans = (engine: string, promptId: string, run: number, inOrder: string[], recommended = inOrder, extra: Partial<ExtractedAnswer> = {}): ExtractedAnswer => ({
  engine,
  promptId,
  run,
  ok: true,
  noResult: false,
  brandsInOrder: inOrder,
  recommended,
  sentiment: inOrder.includes("target") ? { target: 0.5 } : {},
  quotes: {},
  targetCited: inOrder.includes("target") && run === 1,
  citations: [],
  ...extra,
});

// p1, p2: don't name the brand. p3: "Is Acme any good?" (branded). Two engines, unequal answer counts.
const answers: ExtractedAnswer[] = [
  ans("chatgpt_app", "p1", 1, ["lovable", "bolt"]),
  ans("chatgpt_app", "p1", 2, ["lovable"]),
  ans("chatgpt_app", "p1", 3, ["lovable", "target"], ["lovable"]),
  ans("chatgpt_app", "p2", 1, ["bolt"]),
  ans("chatgpt_app", "p2", 2, ["lovable", "bolt"]),
  ans("chatgpt_app", "p2", 3, []),
  ans("chatgpt_app", "p3", 1, ["target"]),
  ans("chatgpt_app", "p3", 2, ["target", "lovable"]),
  ans("chatgpt_app", "p3", 3, ["target"]),
  ans("claude_api", "p1", 1, ["target", "lovable"]),
  ans("claude_api", "p2", 1, ["lovable"]),
  ans("claude_api", "p3", 1, ["target"]),
  ans("claude_api", "p2", 2, [], [], { ok: false }),
];
const intents: Record<string, string> = { p1: "recommendation", p2: "comparison", p3: "branded" };

function metrics(): StoredMetrics {
  const base = computeMetrics(answers, ["chatgpt_app", "claude_api"], brands, 0.75);
  const prompts = ["p1", "p2", "p3"].map((id) => {
    const perEngine: Record<string, { mentioned: number; total: number; noResult: number }> = {};
    for (const a of answers.filter((x) => x.promptId === id)) {
      const pe = (perEngine[a.engine] ??= { mentioned: 0, total: 0, noResult: 0 });
      if (a.noResult) pe.noResult++;
      else if (a.ok) {
        pe.total++;
        if (a.brandsInOrder.includes("target")) pe.mentioned++;
      }
    }
    const w = base.promptWinners[id];
    return { id, text: id, intent: intents[id], winner: w ? (base.brands.find((b) => b.key === w)?.name ?? null) : null, winnerIsTarget: w === "target", perEngine };
  });
  return {
    ...base,
    prompts,
    quotes: { aboutYou: [], insteadOfYou: [] },
    factErrors: [],
    outreach: [],
    site: { brandName: "Acme", category: "App builders", urlInventory: {}, pages: [], usedContextDev: true },
    engineVia: {},
  } as StoredMetrics;
}

const rows: AnswerRow[] = answers.map((a, i) => ({ id: String(i), promptId: a.promptId, engine: a.engine, run: a.run, ok: a.ok, noResult: a.noResult, brands: a.brandsInOrder, recs: a.recommended }));

describe("engine order and names", () => {
  it("orders ChatGPT, AI Overviews, Gemini, Perplexity, Claude, live web", () => {
    expect(sortEngines(["web_answer", "claude_api", "perplexity_api", "gemini_app", "google_aio", "chatgpt_app"])).toEqual([
      "chatgpt_app",
      "google_aio",
      "gemini_app",
      "perplexity_api",
      "claude_api",
      "web_answer",
    ]);
    expect(sortEngines(["unknown", "claude_api"])).toEqual(["claude_api", "unknown"]);
  });
});

describe("score disclosure", () => {
  it("reproduces the stored score from its five components", () => {
    const m = metrics();
    const { parts, total } = scoreParts(m);
    expect(parts.map((p) => p.max)).toEqual([40, 20, 15, 15, 10]);
    expect(Math.abs(total - m.score)).toBeLessThanOrEqual(1);
    for (const p of parts) expect(p.points).toBeLessThanOrEqual(p.max + 1e-9);
  });

  it("matches the score for a brand that is never mentioned (no sentiment points) and for a leader", () => {
    const none = computeMetrics([ans("chatgpt_app", "p1", 1, ["lovable"])], ["chatgpt_app"], brands, 1);
    const m1 = { ...metrics(), ...none } as StoredMetrics;
    expect(scoreParts(m1).total).toBe(none.score);
    expect(scoreParts(m1).parts.find((p) => p.key === "sentiment")!.points).toBe(0);
    const lead = computeMetrics([ans("chatgpt_app", "p1", 1, ["target", "lovable"]), ans("chatgpt_app", "p2", 1, ["target"])], ["chatgpt_app"], brands, 0.5);
    const m2 = { ...metrics(), ...lead } as StoredMetrics;
    expect(scoreParts(m2).total).toBe(lead.score);
  });
});

describe("branded / unbranded headline", () => {
  it("splits the questions that name you from the ones that don't", () => {
    const m = metrics();
    const h = headlineNumbers(m);
    // Unbranded: ChatGPT 1 of 6, Claude 1 of 2 (the failed call isn't counted) => (1/6 + 1/2) / 2.
    expect(h.unbranded!.questions).toBe(2);
    expect(h.unbranded!.mentionRate).toBeCloseTo((1 / 6 + 1 / 2) / 2);
    expect(h.unbranded!.mentioned).toBe(2);
    expect(h.unbranded!.answers).toBe(8);
    expect(h.unbranded!.leader).toBeNull(); // needs the answer tallies
    expect(h.branded!.mentionRate).toBe(1);
    expect(h.raw).toEqual({ mentioned: 6, answers: 12, engines: 2 });
  });

  it("names the leader and counts recommendations from the stored answers", () => {
    const m = metrics();
    const stats = tallyAnswers(rows, new Set(["p3"]));
    const h = headlineNumbers(m, stats);
    // Lovable on unbranded: ChatGPT 4 of 6, Claude 2 of 2 => (4/6 + 1) / 2.
    expect(h.unbranded!.leader).toEqual({ name: "Lovable", rate: (4 / 6 + 1) / 2 });
    // The ChatGPT answer that names Acme recommends Lovable only; Claude's recommends Acme.
    expect(h.unbranded!.recommended).toBe(1);
    expect(headlineSentence(h, "Acme")).toBe("On the 2 buyer questions that don't name you, AI mentioned Acme in 33% of answers and recommended it in 1 of 8. Lovable: 83%.");
    expect(brandedSentence(h)).toBe("When buyers ask about you by name: mentioned in 100% of answers.");
  });

  it("says 'none' when never recommended and skips the branded line when no question names you", () => {
    const m = metrics();
    m.prompts = m.prompts.filter((p) => p.intent !== "branded");
    const stats = tallyAnswers(
      rows.filter((r) => r.promptId !== "p3").map((r) => ({ ...r, recs: [] })),
      new Set(),
    );
    const h = headlineNumbers(m, stats);
    expect(h.branded).toBeNull();
    expect(brandedSentence(h)).toBeNull();
    expect(headlineSentence(h, "Acme")).toContain("recommended it in none.");
  });

  it("handles old reports with no prompts", () => {
    const m = { ...metrics(), prompts: [] } as StoredMetrics;
    const h = headlineNumbers(m);
    expect(h.unbranded).toBeNull();
    expect(headlineSentence(h, "Acme")).toBeNull();
  });
});

describe("answers in detail", () => {
  const m = metrics();
  const tracked = trackedBrands(m);

  it("finds the brands an answer names, in order, with the scoring matcher", () => {
    expect(brandsIn("Try Lovable or Bolt; acme.io is newer.", tracked)).toEqual(["lovable", "bolt", "target"]);
    expect(brandsIn(null, tracked)).toEqual([]);
  });

  it("returns non-overlapping brand spans to bold", () => {
    const text = "Lovable and Acme. Also Lovable's templates and acme.io.";
    const spans = brandSpans(text, tracked);
    expect(spans.map((s) => text.slice(s.start, s.end))).toEqual(["Lovable", "Acme", "Lovable's", "acme.io"]);
    expect(spans.every((s, i) => i === 0 || s.start >= spans[i - 1].end)).toBe(true);
  });

  it("builds /answers links that keep the token and add filters and the anchor", () => {
    expect(answersLink("/r/x/answers?t=abc", { q: "p1", engine: "chatgpt_app" })).toBe("/r/x/answers?t=abc&q=p1&engine=chatgpt_app#q-p1");
    expect(answersLink("/r/x/answers?s=s%2B1", { brand: "lovable" })).toBe("/r/x/answers?s=s%2B1&brand=lovable");
    expect(answersLink(undefined, { q: "p1" })).toBeUndefined();
  });

  it("matches drafted pitch emails to outreach pages by title", () => {
    const outreach = [
      { url: "https://zapier.com/a", title: "The 5 Best No-Code App Builders", domain: "zapier.com" },
      { url: "https://g2.com/b", title: "Best AI app builders", domain: "g2.com" },
      { url: "https://x.com/c", domain: "x.com" },
    ];
    const map = pitchFor(outreach, [{ to: "Best AI App Builders" }, { to: "The 5 best no-code app builders (Zapier)" }]);
    expect(map.get("https://zapier.com/a")).toBe(1);
    expect(map.get("https://g2.com/b")).toBe(0);
    expect(map.has("https://x.com/c")).toBe(false);
  });

  it("reads the pipeline's new optional fields defensively", () => {
    expect(reportExtras(m)).toMatchObject({ competitorPages: [], unconfirmedClaims: [], fixkitPending: false, aliases: [] });
    const withNew = { ...m, competitorPages: [{ url: "https://v0.app", domain: "v0.app", brand: "v0", citations: 39, engines: ["chatgpt_app"] }], fixkitPending: true } as StoredMetrics;
    expect(reportExtras(withNew).competitorPages).toHaveLength(1);
    expect(reportExtras(withNew).fixkitPending).toBe(true);
  });
});

describe("alias-only mentions (target aliases aren't stored; the stored extraction was matched with them)", () => {
  const m = metrics();
  const tracked = trackedBrands(m);
  const row = (text: string, order: unknown, recs: unknown = []) =>
    answerRow({ id: "a1", promptId: "p1", engine: "chatgpt_app", run: 1, ok: true, noResult: false, answerText: text, recs, order }, tracked);

  it("adds you at your stored position when only an alias named you", () => {
    expect(withStoredTarget(["lovable", "bolt"], ["lovable", "target", "bolt"])).toEqual(["lovable", "target", "bolt"]);
    expect(withStoredTarget(["lovable"], ["target", "lovable"])).toEqual(["target", "lovable"]);
    expect(withStoredTarget(["lovable"], ["lovable"])).toEqual(["lovable"]);
    expect(withStoredTarget(["lovable"], null)).toEqual(["lovable"]);
    expect(withStoredTarget(["target", "lovable"], ["lovable", "target"])).toEqual(["target", "lovable"]);
  });

  it("counts the alias-only answer as a mention in the row and in the tallies", () => {
    const r = row("Try Lovable, or Roadrunner Studio (an alias) if you want speed.", ["lovable", "target"], ["target", "lovable"]);
    expect(r.brands).toEqual(["lovable", "target"]);
    expect(r.recs).toEqual(["target", "lovable"]);
    const t = tallyAnswers([r], new Set());
    expect(t.unbranded.chatgpt_app.mentions.target).toBe(1);
    expect(t.unbranded.chatgpt_app.recs.target).toBe(1);
  });

  it("never adds brands to failed or empty answers", () => {
    const failed = answerRow({ id: "a2", promptId: "p1", engine: "chatgpt_app", run: 1, ok: false, noResult: false, answerText: null, recs: null, order: ["target"] }, tracked);
    expect(failed.brands).toEqual([]);
  });
});

describe("Done-for-you offer eligibility", () => {
  const pro = { kind: "pro", status: "complete", source: "web", agencyId: null, whiteLabel: null, orderId: "o1" };
  const paid = { tier: "pro", status: "paid" };

  it("offers the upgrade on a paid, original Pro report with no Done-for-you order", () => {
    expect(dfyOfferState(pro, paid, false)).toBe("offer");
    expect(dfyOfferState(pro, { tier: "upgrade", status: "partially_refunded" }, false)).toBe("offer");
    expect(dfyOfferState(pro, { tier: "pro", status: "dev_unpaid" }, false)).toBe("offer");
  });

  it("says the order is under way to Done-for-you buyers and after the upgrade", () => {
    expect(dfyOfferState(pro, { tier: "dfy", status: "paid" }, false)).toBe("taken");
    expect(dfyOfferState(pro, paid, true)).toBe("taken");
  });

  it("shows nothing on unpaid, refunded, agency, white-label, re-run, sample or Snapshot reports", () => {
    expect(dfyOfferState({ ...pro, orderId: null }, null, false)).toBeNull();
    expect(dfyOfferState(pro, { tier: "pro", status: "refunded" }, false)).toBeNull();
    expect(dfyOfferState(pro, { tier: "pro", status: "pending" }, false)).toBeNull();
    expect(dfyOfferState({ ...pro, agencyId: "ag" }, paid, false)).toBeNull();
    expect(dfyOfferState({ ...pro, whiteLabel: { agencyName: "X" } }, paid, false)).toBeNull();
    expect(dfyOfferState({ ...pro, source: "rerun" }, paid, false)).toBeNull();
    expect(dfyOfferState({ ...pro, source: "sample" }, paid, false)).toBeNull();
    expect(dfyOfferState({ ...pro, kind: "snapshot" }, { tier: "snapshot", status: "paid" }, false)).toBeNull();
    expect(dfyOfferState({ ...pro, status: "running" }, paid, false)).toBeNull();
  });
});

describe("fact-check copy", () => {
  it("promises the site's sentence only when every row quotes it", () => {
    expect(factCheckCopy([{ siteQuote: "Plans from $29/month." }]).intro).toMatch(/sentence from your site/);
    expect(factCheckCopy([]).allQuoted).toBe(true);
    const old = factCheckCopy([{ siteQuote: "Plans from $29/month." }, {}]);
    expect(old.allQuoted).toBe(false);
    expect(old.intro).not.toMatch(/sentence/);
    expect(factCheckCopy([{ siteQuote: "  " }]).allQuoted).toBe(false);
  });
});

describe("PDF button in in-app browsers", () => {
  it("detects in-app browsers that drop blob downloads", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.30")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 360.0.0")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/490.0]")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/350.0 Mobile/15E148 Safari/604.1")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")).toBe(false);
    expect(isInAppBrowser("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36")).toBe(false);
  });
});
