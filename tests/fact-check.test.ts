import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { name: string; user: string }[] = [];
let answers: Record<string, unknown[]> = {};
vi.mock("@/lib/llm", () => ({
  structured: vi.fn(async (opts: { name: string; user: string }) => {
    calls.push({ name: opts.name, user: opts.user });
    const queue = answers[opts.name] ?? [];
    return queue.length ? queue.shift() : null;
  }),
}));

import { factAudit, verifiedCandidate, unconfirmedList, MAX_UNCONFIRMED } from "@/lib/pipeline/writer";
import { cleanQuote, findQuote, hasLeak, NOT_STATED_RE, stripLeakText, stripLeaks } from "@/lib/analysis/copy-guard";
import { cleanStoredReport, pitchIsFor, reconcileSummary, splitStoredFacts } from "@/lib/analysis/stored-cleanup";
import { templateSummary } from "@/lib/analysis/summary-template";
import { buildFixes } from "@/lib/analysis/recommendations";
import { computeMetrics } from "@/lib/analysis/scoring";

const pages = [
  { url: "https://acme.com/", text: "# Acme\n\nAcme is a **CRM for small teams**. Plans start at $29 per user per month.\n\nFounded in 2019 in Berlin." },
  { url: "https://acme.com/pricing", text: "## Pricing\n\nStarter: $29 per user per month. Pro: $59 per user per month. No free plan." },
];
const profile = { brandName: "Acme", keyFacts: [{ fact: "Plans start at $29", sourceUrl: "https://acme.com/pricing" }] } as never;

const check = (over: Record<string, unknown>) => ({ claim: "Acme has a free plan", verdict: "incorrect", correctFact: "Acme has no free plan.", siteQuote: "No free plan.", siteUrl: "https://acme.com/pricing", confidence: 0.9, ...over }) as never;

describe("verifiedCandidate (deterministic gate)", () => {
  it("accepts an error whose quote is on the site, and records the page it's on", () => {
    expect(verifiedCandidate(check({ siteUrl: "https://acme.com/" }), "chatgpt_app", pages)).toMatchObject({ siteQuote: "No free plan.", siteUrl: "https://acme.com/pricing", truth: "Acme has no free plan." });
  });
  it("matches quotes through markdown and whitespace", () => {
    expect(findQuote("Acme is a CRM for small teams.", pages)).toEqual({ url: "https://acme.com/" });
  });
  it("drops results with no quote, a quote not on the site, or a 'not stated' correction", () => {
    expect(verifiedCandidate(check({ siteQuote: null }), "e", pages)).toBeNull();
    expect(verifiedCandidate(check({ siteQuote: "Acme never offered a free plan to anyone." }), "e", pages)).toBeNull();
    expect(verifiedCandidate(check({ correctFact: "The site does not list Product Hunt descriptions in the provided facts." }), "e", pages)).toBeNull();
    expect(verifiedCandidate(check({ verdict: "unverifiable" }), "e", pages)).toBeNull();
    expect(verifiedCandidate(check({ confidence: 0.5 }), "e", pages)).toBeNull();
  });
  it("NOT_STATED_RE catches the sample's non-errors", () => {
    expect(NOT_STATED_RE.test("The site says Grow mode creates launch posts, but it does not list Product Hunt descriptions")).toBe(true);
    expect(NOT_STATED_RE.test("Pricing is not stated on the site")).toBe(true);
    expect(NOT_STATED_RE.test("Plans start at $29 per user per month")).toBe(false);
  });
});

describe("factAudit", () => {
  beforeEach(() => {
    calls.length = 0;
    answers = {};
  });

  it("keeps only errors the second check confirms; the rest become unconfirmed claims", async () => {
    answers.fact_audit = [
      {
        checks: [
          check({}),
          check({ claim: "Acme was founded in 2015", correctFact: "Acme was founded in 2019.", siteQuote: "Founded in 2019 in Berlin." }),
          check({ claim: "Acme integrates with Slack", verdict: "unverifiable", correctFact: null, siteQuote: null }),
          check({ claim: "Acme turns specs into apps", correctFact: "Acme generates a React codebase.", siteQuote: "Acme generates a React codebase." }), // not on the site
        ],
      },
    ];
    answers.fact_contradiction = [{ results: [{ id: 0, contradicts: true }, { id: 1, contradicts: false }] }];
    const r = await factAudit(profile, { chatgpt_app: ["Acme has a free plan", "Acme was founded in 2015"] }, "rep", pages);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatchObject({ claim: "Acme has a free plan", siteQuote: "No free plan.", siteUrl: "https://acme.com/pricing", engine: "chatgpt_app" });
    expect(r.unconfirmed.map((u) => u.claim)).toEqual(["Acme turns specs into apps", "Acme was founded in 2015", "Acme integrates with Slack"]);
    // The audit sees the scraped site text, not only the extracted key facts.
    expect(calls.find((c) => c.name === "fact_audit")?.user).toContain("No free plan.");
  });
  it("confirms nothing when the second check fails", async () => {
    answers.fact_audit = [{ checks: [check({})] }];
    const r = await factAudit(profile, { chatgpt_app: ["Acme has a free plan"] }, "rep", pages);
    expect(r.errors).toEqual([]);
    expect(r.unconfirmed).toEqual([{ claim: "Acme has a free plan", engine: "chatgpt_app" }]);
  });
  it("retries once when the output leaks pipeline wording, then strips it", async () => {
    answers.fact_audit = [
      { checks: [check({ correctFact: "Per the provided facts, Acme has no free plan." })] },
      { checks: [check({ correctFact: "Acme has no free plan. This is based on the provided facts." })] },
    ];
    answers.fact_contradiction = [{ results: [{ id: 0, contradicts: true }] }];
    const r = await factAudit(profile, { chatgpt_app: ["Acme has a free plan"] }, "rep", pages);
    expect(calls.filter((c) => c.name === "fact_audit")).toHaveLength(2);
    expect(r.errors[0].truth).toBe("Acme has no free plan.");
  });
  it("caps unconfirmed claims at 8, distinct", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ claim: `Claim ${i % 10}`, engine: "e" }));
    const out = unconfirmedList(many);
    expect(out).toHaveLength(MAX_UNCONFIRMED);
    expect(new Set(out.map((x) => x.claim)).size).toBe(out.length);
  });
});

describe("fixes and stored reports", () => {
  const m = computeMetrics([], ["chatgpt_app"], [{ key: "target", name: "Acme", domain: "acme.com", isTarget: true }], 1);
  const site = (total: number) => ({ tech: [], pages: [], urlInventory: { hasPricing: true, hasFaq: false, hasCompare: false, hasAlternatives: false, hasCaseStudies: false, hasBlog: false, hasAbout: false, total }, profile: { category: "CRM software", isLocalBusiness: false } }) as never;

  it("only adds 'Correct the wrong facts' with at least one verified error", () => {
    expect(buildFixes({ metrics: m, site: site(10), brandName: "Acme", outreach: [], factErrors: 0, branded: { sentiment: null } }).some((f) => f.id === "facts")).toBe(false);
    expect(buildFixes({ metrics: m, site: site(10), brandName: "Acme", outreach: [], factErrors: 1, branded: { sentiment: null } }).find((f) => f.id === "facts")?.title).toBe("Correct the 1 wrong fact AI repeats about you");
  });
  it("words missing-page fixes as conditions when the site's page list couldn't be read", () => {
    const known = buildFixes({ metrics: m, site: site(10), brandName: "Acme", topCompetitor: "Northwind", outreach: [], factErrors: 0, branded: { sentiment: null } });
    const unknown = buildFixes({ metrics: m, site: site(0), brandName: "Acme", topCompetitor: "Northwind", outreach: [], factErrors: 0, branded: { sentiment: null } });
    expect(known.find((f) => f.id === "comparison-pages")?.why).toContain("you have no comparison");
    const c = unknown.find((f) => f.id === "comparison-pages")!;
    expect(c.why).toContain("If you don't already have a “vs Northwind” page");
    expect(c.why).not.toContain("you have no");
    expect(unknown.find((f) => f.id === "faq")?.why).toContain("can't tell whether");
  });
  it("drops the sample's 'not stated' errors at view time and moves them to unconfirmed", () => {
    const stored = [
      { claim: "Turns specs into apps", truth: "ProjectAAL generates a working React and TypeScript codebase.", engine: "gemini_app", sourceUrl: null },
      { claim: "Generates Product Hunt descriptions", truth: "The site says Grow mode creates launch posts, but it does not list Product Hunt descriptions in the provided facts.", engine: "chatgpt_app", sourceUrl: null },
    ];
    const r = splitStoredFacts(stored);
    expect(r.errors.map((e) => e.claim)).toEqual(["Turns specs into apps"]);
    expect(r.unconfirmed).toEqual([{ claim: "Generates Product Hunt descriptions", engine: "chatgpt_app" }]);
  });
  it("rewrites or removes the wrong-facts clause in a stored summary", () => {
    const s = "ProjectAAL won 4 of 50 prompts, and AI repeated 2 wrong facts about the brand. The main fixes are to get onto the 11 lists, close the gap with Builder.io, and correct the 2 wrong facts.";
    expect(reconcileSummary(s, { facts: [2, 0] })).toBe("ProjectAAL won 4 of 50 prompts. The main fixes are to get onto the 11 lists, close the gap with Builder.io.");
    expect(reconcileSummary(s, { facts: [2, 1] })).toContain("AI repeated 1 wrong fact about the brand");
  });
  it("cleans a stored report end to end: fact fix recounted, quotes and fix kit cleaned", () => {
    const metrics = {
      ...m,
      outreach: [],
      competitorPages: [],
      factErrors: [
        { claim: "a", truth: "It does not mention X.", engine: "e", sourceUrl: null },
        { claim: "b", truth: "Founded in 2019.", engine: "e", sourceUrl: null },
      ],
      quotes: { aboutYou: [{ engine: "gemini_app", prompt: "p", quote: "Acme gives you exportable code.www.zite.com", sentiment: 0.5 }], insteadOfYou: [] },
      site: { brandName: "Acme" },
    };
    const fixes = [{ id: "facts", tier: "C", title: "Correct the 2 wrong facts AI repeats about you" }] as never;
    const fixkit = { faq: [{ q: "Price?", a: "From $29. Prices are only included where they are confirmed from the provided facts." }], faqJsonLd: "{}", pitchEmails: [] };
    const out = cleanStoredReport({ metrics, fixes, fixkit, summary: { headline: "", summary: "AI repeated 2 wrong facts." }, faqJsonLd: (f) => JSON.stringify(f) });
    expect(out.fixes[0].title).toBe("Correct the 1 wrong fact AI repeats about you");
    expect(out.metrics.unconfirmedClaims).toEqual([{ claim: "a", engine: "e" }]);
    expect(out.metrics.quotes!.aboutYou[0].quote).toBe("Acme gives you exportable code.");
    expect(out.fixkit!.faq![0].a).toBe("From $29.");
    expect(out.fixkit!.faqJsonLd).not.toContain("provided facts");
    expect(out.summary.summary).toBe("AI repeated 1 wrong fact.");
  });
});

describe("copy guard", () => {
  it("detects leaked pipeline wording anywhere in an object, except JSON-LD", () => {
    expect(hasLeak({ a: [{ b: "Based on the supplied facts" }] })).toBe(true);
    expect(hasLeak({ faqJsonLd: "the provided facts" })).toBe(false);
  });
  it("strips the parenthetical, the clause or the whole sentence", () => {
    expect(stripLeakText("Acme costs $29 (per the provided facts). It has SSO.")).toBe("Acme costs $29. It has SSO.");
    expect(stripLeakText("Acme costs $29, according to the site facts.")).toBe("Acme costs $29.");
    expect(stripLeakText("Acme costs $29. The facts given don't cover support. It has SSO.")).toBe("Acme costs $29. It has SSO.");
    expect(stripLeakText("- Price: $29\n- Only confirmed from the provided facts\n- SSO")).toBe("- Price: $29\n- SSO");
    expect(stripLeaks({ x: ["fine", "Using the facts above, Acme is good."] })).toEqual({ x: ["fine", ""] });
  });
  it("cleans quotes: glued domains and citation markers", () => {
    expect(cleanQuote("…lets you export code.www.zite.com")).toBe("…lets you export code.");
    expect(cleanQuote("Zite is fast. https://zite.com/pricing")).toBe("Zite is fast.");
    expect(cleanQuote("Zite is fast [1][2].")).toBe("Zite is fast.");
    expect(cleanQuote("Zite is fast【4†source】.")).toBe("Zite is fast.");
    expect(cleanQuote("Try it at zite.com")).toBe("Try it at zite.com");
  });
});

describe("reconcileSummary works per sentence (stored summaries never end up broken)", () => {
  const base = computeMetrics([], ["chatgpt_app"], [{ key: "target", name: "Acme", domain: "acme.com", isTarget: true }, { key: "lovable", name: "Lovable", domain: "lovable.dev" }], 1);
  const tpl = (fixTitle: string) => templateSummary("Acme", base, [{ title: fixTitle }], 20).summary;

  it("rewrites the template's 'Start with:' from the cleaned first fix, never 'Start with:.'", () => {
    const s = tpl("Correct the 3 wrong facts AI repeats about you");
    expect(s).toContain("Start with: correct the 3 wrong facts AI repeats about you.");
    const out = reconcileSummary(s, { facts: [3, 0] }, { firstFix: "Get onto the 4 “best of” lists AI reads" });
    expect(out).toContain("We found 20 frequently cited pages that mention competitors but not you. Start with: get onto the 4 “best of” lists AI reads.");
    expect(out).not.toMatch(/:\s*\./);
    // No fix left: the sentence goes, the rest stays.
    const none = reconcileSummary(s, { facts: [3, 0] });
    expect(none).toMatch(/but not you\.$/);
    expect(none).not.toContain("Start with");
  });
  it("handles the 'best of' fix going to zero the same way", () => {
    const s = tpl("Get onto the 11 “best of” lists AI reads");
    const out = reconcileSummary(s, { lists: [11, 0], pages: [20, 9] }, { firstFix: "Publish an FAQ page" });
    expect(out).toContain("We found 9 frequently cited pages that mention competitors but not you. Start with: publish an FAQ page.");
    expect(reconcileSummary(s, { lists: [11, 0] })).not.toMatch(/Start with|:\s*\./);
    // A non-zero recount keeps the sentence.
    expect(reconcileSummary(s, { lists: [11, 3] })).toContain("Start with: get onto the 3 “best of” lists AI reads.");
  });
  it("drops the whole sentence when the count is its main clause, and falls back when too little is left", () => {
    const s = "AI gets 2 wrong facts about your pricing, which costs you deals. Lovable leads with 40%.";
    // Never "which costs you deals. …".
    expect(reconcileSummary(s, { facts: [2, 0] })).toBe("Lovable leads with 40%.");
    expect(reconcileSummary(s, { facts: [2, 0] }, { fallback: "FALLBACK" })).toBe("FALLBACK");
    const long = "Acme was mentioned in 12% of 300 answers. AI gets 2 wrong facts about your pricing, which costs you deals. Lovable leads with 40% share of voice.";
    expect(reconcileSummary(long, { facts: [2, 0] })).toBe("Acme was mentioned in 12% of 300 answers. Lovable leads with 40% share of voice.");
  });
  it("never returns an empty lead paragraph", () => {
    const s = "We found 2 wrong facts and 11 “best of” lists. Fix the 2 wrong facts first.";
    expect(reconcileSummary(s, { facts: [2, 0] }, { fallback: "Across 300 AI answers, Acme was mentioned in 12% of answers." })).toBe("Across 300 AI answers, Acme was mentioned in 12% of answers.");
    expect(reconcileSummary(s, { facts: [2, 0] })).not.toBe("");
  });
  it("cleanStoredReport falls back to the template summary built from the cleaned data", () => {
    const metrics = {
      ...base,
      outreach: [],
      competitorPages: [],
      factErrors: [{ claim: "a", truth: "It does not mention X.", engine: "e", sourceUrl: null }],
      site: { brandName: "Acme" },
    };
    const fixes = [{ id: "facts", tier: "C", title: "Correct the 1 wrong fact AI repeats about you" }, { id: "faq", tier: "B", title: "Publish an FAQ page" }] as never;
    const out = cleanStoredReport({ metrics, fixes, fixkit: null, summary: { headline: "AI gets 1 wrong fact about Acme", summary: "We found 1 wrong fact. Fix the 1 wrong fact first." } });
    expect(out.summary.summary).toBe(templateSummary("Acme", base, [{ title: "Publish an FAQ page" }], 0).summary);
    expect(out.summary.headline).toBe(templateSummary("Acme", base, [], 0).headline);
    expect(out.summary.summary).toContain("Start with: publish an FAQ page.");
  });
});

describe("cleanQuote keeps hostnames that are part of the quote", () => {
  it("only strips a glued www./http link, never a subdomain's dot", () => {
    expect(cleanQuote("You can sign up at www.zite.com")).toBe("You can sign up at www.zite.com");
    expect(cleanQuote("Try it at app.lovable.dev")).toBe("Try it at app.lovable.dev");
    expect(cleanQuote("Visit docs.github.com")).toBe("Visit docs.github.com");
    expect(cleanQuote("Build it in minutes at https://www.zite.com")).toBe("Build it in minutes at https://www.zite.com");
    expect(cleanQuote("…lets you export code.https://zite.com/x")).toBe("…lets you export code.");
  });
});

describe("pitch drafts dropped with a moved page match its exact title", () => {
  it("a vendor homepage titled 'Website' doesn't take pitches to independent lists with it", () => {
    expect(pitchIsFor("Supabase: Website", "Website")).toBe(true);
    expect(pitchIsFor("Website", "Website")).toBe(true);
    expect(pitchIsFor("Website Planet: Best no-code app builders", "Website")).toBe(false);
    expect(pitchIsFor("Best Base44 alternatives", "Base44")).toBe(false);
  });
});
