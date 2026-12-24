import { describe, expect, it } from "vitest";
import { firstSentence, planTaskAnchor, startHere, type StartHereInput } from "@/lib/start-here";
import { cleanStoredReport, withStartWith } from "@/lib/analysis/stored-cleanup";
import { computeMetrics } from "@/lib/analysis/scoring";
import { templateSummary } from "@/lib/analysis/summary-template";
import type { Fix } from "@/lib/analysis/recommendations";

const fix = (id: string, phase: 30 | 60 | 90, title: string, over: Partial<Fix> = {}): Fix => ({
  id,
  tier: "A",
  title,
  why: `Why ${id}. More detail.`,
  how: `Do ${id} first. Then the rest.`,
  impact: "High",
  effort: "Medium",
  phase,
  evidence: [],
  ...over,
});

const FIXES = [
  fix("listicle-gap", 60, "Get onto the 9 “best of” lists AI reads", { why: "AI engines cited 9 comparison/listicle pages that mention competitors but not Acme. These pages matter." }),
  fix("brand-mentions", 90, "Close the brand-mention gap with Rival"),
  fix("facts", 30, "Correct the 1 wrong fact AI repeats about you", { how: "Publish a clear “at a glance” facts page (draft in the Fix kit), make pricing explicit. Then update profiles." }),
  fix("faq", 30, "Answer your buyers' questions on your site"),
];

function input(over: Omit<Partial<StartHereInput>, "metrics"> & { metrics?: Partial<StartHereInput["metrics"]> } = {}): StartHereInput {
  const { metrics, ...rest } = over;
  return {
    kind: "pro",
    domain: "acme.com",
    fixes: FIXES,
    tech: [{ id: "gptbot", label: "ChatGPT crawler allowed", status: "pass", weight: 1, detail: "ok" }],
    fixkit: {
      faq: [],
      redditGuide: [],
      pitchEmails: [{ to: "Best CRMs for small teams", subject: "s", body: "b" }],
      comparisonPage: { h1: "Acme vs Rival", intro: "", rows: [], whoShouldChoose: "", faq: [] },
    } as never,
    ...rest,
    metrics: {
      site: { brandName: "Acme", category: "CRM", urlInventory: { total: 40, hasPricing: true, hasFaq: true, hasCompare: false, hasAlternatives: false, hasCaseStudies: true, hasAbout: true }, pages: [], usedContextDev: true },
      brands: [
        { key: "rival", name: "Rival", isTarget: false, mentionRate: 0.68 },
        { key: "target", name: "Acme", isTarget: true, mentionRate: 0.09 },
      ] as never,
      prompts: [
        { id: "p1", text: "Acme vs Rival?", intent: "comparison", winner: null, winnerIsTarget: false, perEngine: {} },
        { id: "p2", text: "Best CRM?", intent: "recommendation", winner: null, winnerIsTarget: false, perEngine: {} },
      ],
      outreach: [
        // A rival's own list never comes first, however often it's cited.
        { url: "https://rival.com/best", title: "Best CRMs (by Rival)", domain: "rival.com", type: "listicle", citations: 50, engines: ["chatgpt_app"], competitorsMentioned: [], action: "Pitch", note: "Vendor's own list: low odds" },
        { url: "https://g2.com/best", title: "Best CRMs for small teams", domain: "g2.com", type: "listicle", citations: 12, engines: ["perplexity_api", "chatgpt_app"], competitorsMentioned: ["rival"], action: "Pitch inclusion" },
        { url: "https://capterra.com/x", title: "Capterra CRM", domain: "capterra.com", type: "review", citations: 4, engines: ["claude_api"], competitorsMentioned: ["rival"], action: "Claim profile" },
      ],
      ...metrics,
    } as StartHereInput["metrics"],
  };
}

describe("startHere", () => {
  it("Pro: plan task #1, the top pitchable page with its pitch, then the comparison draft", () => {
    const a = startHere(input(), { planHref: "/p/r1?t=x" });
    expect(a.map((x) => x.key)).toEqual(["plan", "pitch", "fixkit"]);
    // Contract 6: the first 30-day fix, not fixes[0]. Contract 5: its plan anchor.
    expect(a[0].title).toBe("Correct the 1 wrong fact AI repeats about you");
    expect(a[0].how).toBe("Publish a clear “at a glance” facts page (draft in the Fix kit), make pricing explicit.");
    expect(a[0].href).toBe("/p/r1?t=x#task-fix-facts");
    expect(a[0].cta).toBe("Open in your plan");
    expect(a[1]).toMatchObject({ title: "Pitch “Best CRMs for small teams”", why: "g2.com · cited 12× by ChatGPT and Perplexity", href: "#pitch-0", cta: "Copy the pitch" });
    expect(a[2]).toMatchObject({ title: "Publish the comparison page draft", cta: "Copy the draft" });
    expect(a[2].why).toBe("1 of your 2 buyer questions compare products; AI mentions Rival in 68% of answers and Acme in 9%.");
  });

  it("links to #plan without a plan link (shared viewers, the sample)", () => {
    const a = startHere(input());
    expect(a[0]).toMatchObject({ href: "#plan", cta: "See it in the plan" });
  });

  it("Pro with no pitchable outreach falls back to the content gap, never the vendor's own list", () => {
    const base = input();
    const a = startHere(input({ metrics: { outreach: base.metrics.outreach.slice(0, 1) } }));
    expect(a.map((x) => x.key)).toEqual(["plan", "fixkit"]);
    expect(a.some((x) => x.key === "pitch")).toBe(false);
    // With no outreach at all and no fix kit yet: the gap card and the review site instead.
    const b = startHere(input({ fixkit: null, metrics: { outreach: [], sources: { topDomains: [{ domain: "g2.com", count: 7, engines: ["chatgpt_app"], type: "review" }] } as never } }));
    expect(b.map((x) => x.key)).toEqual(["plan", "gap", "review"]);
    expect(b[1].title).toBe("Publish a Acme vs Rival page");
    expect(b[1].why).toBe("No comparison or alternatives page among the 40 pages we found on acme.com; AI mentions Rival in 68% of answers and Acme in 9%.");
    expect(b[2]).toMatchObject({ title: "Update your g2.com profile", why: "g2.com · cited 7× by ChatGPT" });
  });

  it("Snapshot: the top content gap, then the top technical blocker", () => {
    const tech = [
      { id: "llms-txt", label: "llms.txt", status: "fail" as const, weight: 0, detail: "Missing.", hygiene: true },
      { id: "oai-searchbot", label: "ChatGPT search crawler allowed", status: "fail" as const, weight: 1, detail: "robots.txt blocks OAI-SearchBot. Fix it." },
    ];
    const fixes = [...FIXES, fix("robots-oai", 30, "Unblock ChatGPT's search crawler (OAI-SearchBot)", { tier: "B", how: "Add to robots.txt:\n```\nUser-agent: OAI-SearchBot\nAllow: /\n```\nBlocking GPTBot is separate." })];
    const a = startHere(input({ kind: "snapshot", fixkit: null, tech, fixes }), { planHref: "/p/r1?t=x" });
    expect(a.map((x) => x.key)).toEqual(["plan", "gap", "blocker"]);
    expect(a[1]).toMatchObject({ title: "Publish a Acme vs Rival page", href: "#content" });
    expect(a[2]).toMatchObject({ title: "Unblock ChatGPT's search crawler (OAI-SearchBot)", why: "robots.txt blocks OAI-SearchBot.", href: "#technical" });
    // Without a blocker: the top review site AI cited.
    const b = startHere(input({ kind: "snapshot", fixkit: null }));
    expect(b.map((x) => x.key)).toEqual(["plan", "gap", "review"]);
    expect(b[2].title).toBe("Update your capterra.com profile");
  });

  it("never repeats plan task #1's advice in another card", () => {
    const fixes = [fix("comparison-pages", 30, "Create an honest “Acme vs Rival” page"), ...FIXES];
    const a = startHere(input({ kind: "snapshot", fixkit: null, fixes }));
    expect(a[0].title).toBe("Create an honest “Acme vs Rival” page");
    expect(a.some((x) => x.key === "gap" && x.title.includes(" vs "))).toBe(false);
  });

  it("never shows the FAQ advice twice when the faq fix is plan task #1 (gap falls through to the next missing page)", () => {
    const fixes = [fix("listicle-gap", 60, "Get onto the lists"), fix("faq", 30, "Answer your buyers' questions on your site")];
    const inv = { total: 40, hasCompare: true, hasPricing: true, hasFaq: false };
    const site = { brandName: "Acme", category: "CRM", urlInventory: inv, pages: [], usedContextDev: true };
    const a = startHere(input({ kind: "snapshot", fixkit: null, fixes, metrics: { outreach: [], site } as never }));
    expect(a[0]).toMatchObject({ key: "plan", title: "Answer your buyers' questions on your site" });
    expect(a.filter((x) => /answer your buyers/i.test(x.title))).toHaveLength(1);
    // With another page missing, the content gap card names that one instead.
    const b = startHere(input({ kind: "snapshot", fixkit: null, fixes, metrics: { outreach: [], site: { ...site, urlInventory: { ...inv, hasCaseStudies: false } } } as never }));
    expect(b.map((x) => x.title)).toEqual(["Answer your buyers' questions on your site", "Publish a customer story"]);
    // Pro with no pitch or fix kit: same rule.
    const c = startHere(input({ fixkit: null, fixes, metrics: { outreach: [], site } as never }));
    expect(c.filter((x) => /answer your buyers/i.test(x.title))).toHaveLength(1);
  });

  it("returns nothing to do for an empty report rather than inventing actions", () => {
    const a = startHere(input({ fixes: [], fixkit: null, metrics: { outreach: [], site: { brandName: "Acme", category: "", urlInventory: {}, pages: [], usedContextDev: false } } as never }));
    expect(a).toEqual([]);
  });

  it("summary's 'Start with' equals card 1, for old template summaries and model-written ones", () => {
    const metrics = { ...computeMetrics([], ["chatgpt_app"], [{ key: "target", name: "Acme", domain: "acme.com", isTarget: true }, { key: "rival", name: "Rival", domain: "rival.com" }], 1), outreach: [], competitorPages: [], factErrors: [], site: { brandName: "Acme" } };
    const card1 = startHere(input())[0].title;
    // An old template summary said fixes[0] ("Get onto the 9 lists"), a phase-60 fix.
    const old = { headline: "h", summary: `Acme was mentioned in 9% of answers. Start with: get onto the 9 “best of” lists AI reads.` };
    const a = cleanStoredReport({ metrics, fixes: FIXES, fixkit: null, summary: old, startWith: true });
    expect(a.summary.summary).toBe(`Acme was mentioned in 9% of answers. Start with: ${card1.charAt(0).toLowerCase()}${card1.slice(1)}.`);
    // A model-written summary without one gets the sentence appended.
    const llm = { headline: "h", summary: "The main fixes are to get onto the lists and close the gap." };
    expect(cleanStoredReport({ metrics, fixes: FIXES, fixkit: null, summary: llm, startWith: true }).summary.summary).toBe(
      "The main fixes are to get onto the lists and close the gap. Start with: correct the 1 wrong fact AI repeats about you.",
    );
    // Free checks are left as written.
    expect(cleanStoredReport({ metrics, fixes: FIXES, fixkit: null, summary: llm }).summary.summary).toBe(llm.summary);
    // New template summaries already start from plan task #1.
    expect(templateSummary("Acme", metrics, FIXES, 0).summary).toContain("Start with: correct the 1 wrong fact AI repeats about you.");
  });
});

describe("helpers", () => {
  it("firstSentence inlines code and never ends on a colon", () => {
    expect(firstSentence("Add to robots.txt:\n```\nUser-agent: OAI-SearchBot\nAllow: /\n```\nBlocking GPTBot is separate.")).toBe("Add to robots.txt: User-agent: OAI-SearchBot / Allow: /.");
    expect(firstSentence("Verify on Builder.io first. Then more.")).toBe("Verify on Builder.io first.");
    expect(firstSentence("Allow `Claude-SearchBot` in robots.txt")).toBe("Allow Claude-SearchBot in robots.txt.");
  });
  it("withStartWith rewrites 'Start by…' and keeps acronyms", () => {
    expect(withStartWith("A. Start by fixing robots. B.", "FAQ pages for buyers")).toBe("A. Start with: FAQ pages for buyers. B.");
    expect(planTaskAnchor("listicle-gap")).toBe("task-fix-listicle-gap");
  });
});
