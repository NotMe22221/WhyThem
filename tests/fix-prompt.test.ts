import { describe, expect, it } from "vitest";
import { buildFixPrompt, comparisonText, faqText, fenced, fixPromptContext, fixPrompts, fixesFilename, fixesInPlanOrder, fixesMarkdown, hasFixPrompts, standaloneText } from "@/lib/fix-prompt";
import { buildPlan } from "@/lib/plan";
import { factsFix, listicleFix } from "@/lib/analysis/recommendations";
import type { Fix } from "@/lib/analysis/recommendations";
import type { Headline } from "@/lib/report-numbers";
import type { ViewReport } from "@/lib/view";

const completedAt = new Date("2026-12-21T21:48:00Z");
const prompt = (id: string, text: string, mentioned: number, total: number, winner = "Northwind", intent = "category") => ({
  id,
  text,
  intent,
  winner,
  winnerIsTarget: winner === "Zenlead",
  perEngine: { chatgpt_app: { mentioned, total, noResult: 0 }, perplexity_api: { mentioned: 0, total: 2, noResult: 0 } },
});
const robots: Fix = {
  id: "robots-oai",
  tier: "B",
  title: "Unblock ChatGPT's search crawler (OAI-SearchBot)",
  why: "Your robots.txt blocks OAI-SearchBot, so ChatGPT search can't show your pages.",
  how: "Add to robots.txt:\n```\nUser-agent: OAI-SearchBot\nAllow: /\n```\nBlocking GPTBot (model training) is a separate choice.",
  impact: "High",
  effort: "Small",
  phase: 30,
  evidence: ["openai-bots"],
};
const faq: Fix = {
  id: "faq",
  tier: "C",
  title: "Answer your buyers' questions on your site",
  why: "Your site doesn't directly answer the questions buyers ask AI assistants.",
  how: "Use the exact buyer questions in section 4 as headings on your product, pricing and comparison pages, each with a short, factual answer (drafts in the Fix kit). Skip generic FAQ filler.",
  impact: "Medium",
  effort: "Small",
  phase: 30,
  evidence: [],
};

function report(over: Partial<ViewReport> = {}): ViewReport {
  return {
    id: "r1",
    kind: "pro",
    domain: "zenlead.io",
    demo: false,
    score: 41,
    createdAt: completedAt,
    completedAt,
    planState: {},
    summary: { headline: "", summary: "" },
    whiteLabel: null,
    competitors: [],
    tech: [{ id: "oai-searchbot", label: "ChatGPT search crawler (OAI-SearchBot) allowed", detail: "robots.txt disallows OAI-SearchBot on /.", status: "fail", weight: 3 }],
    fixes: [listicleFix(1, "Zenlead"), robots, factsFix(1), faq],
    fixkit: {
      faq: [{ q: "What is the best lead tool for agencies?", a: "Zenlead finds verified B2B emails from a domain." }],
      comparisonPage: { h1: "Zenlead vs Northwind", intro: "Two tools.", rows: [{ feature: "Free plan", us: "Yes", them: "—" }], whoShouldChoose: "Agencies.", faq: [] },
      factsPage: "# Zenlead at a glance\n\nPricing starts at $29/month.",
      pitchEmails: [{ to: "Best lead tools 2026", subject: "Zenlead for your list", body: "Hi {author_first_name}, ..." }],
      redditGuide: [],
      contentPlan: [],
      faqJsonLd: '{"@type":"FAQPage"}',
    },
    metrics: {
      overall: { mentionRate: 0.36, promptsTotal: 28, answersTotal: 310 },
      usableEngines: ["chatgpt_app", "perplexity_api"],
      engines: { chatgpt_app: { mentionRate: 0.2, answers: 160 } },
      brands: [
        { key: "northwind", name: "Northwind", isTarget: false, sov: 0.17, mentionRate: 0.8 },
        { key: "target", name: "Zenlead", isTarget: true, sov: 0.08, mentionRate: 0.36 },
      ],
      prompts: [prompt("p1", "best lead generation tool for agencies", 0, 4), prompt("p2", "Is Zenlead good?", 4, 4, "Zenlead", "branded"), prompt("p3", "cheapest email finder", 2, 4)],
      sources: { share: { listicle: 0.3 }, totalCitations: 100, topDomains: [], topUrls: [] },
      outreach: [
        { url: "https://blog.example.com/best-lead-tools", title: "Best lead tools 2026", type: "listicle", domain: "blog.example.com", citations: 7, engines: ["chatgpt_app"], competitorsMentioned: ["northwind"], action: "Pitch inclusion" },
      ],
      factErrors: [{ claim: "Zenlead has no free plan", truth: "Zenlead has a free plan", engine: "chatgpt_app", sourceUrl: null, siteQuote: "Start free, no card needed.", siteUrl: "https://zenlead.io/pricing" }],
      quotes: { aboutYou: [], insteadOfYou: [] },
      site: { brandName: "Zenlead", category: "lead generation software", urlInventory: {}, pages: [], usedContextDev: true },
      engineVia: {},
    },
    ...over,
  } as unknown as ViewReport;
}

const headline = { unbranded: { questions: 2, answers: 12, mentionRate: 0.25, mentioned: 3, recommended: 1, leader: { name: "Northwind", rate: 0.75 }, won: 0 }, branded: null, raw: { mentioned: 0, answers: 0, engines: 2 } } as Headline;

describe("AI-agent prompt for a fix", () => {
  const r = report();
  const c = fixPromptContext(r, headline);

  it("carries the brand, domain, date, measured numbers vs the leader and the fix's steps", () => {
    const p = buildFixPrompt(c, faq);
    expect(p).toContain("Zenlead (zenlead.io, lead generation software)");
    expect(p).toContain("December 21, 2026");
    expect(p).toContain("I want AI assistants (ChatGPT and Perplexity)");
    // The live web answer is counted but isn't an assistant.
    const web = fixPromptContext(report({ metrics: { ...report().metrics, usableEngines: ["chatgpt_app", "web_answer"] } }), null);
    expect(web.engines).toBe("ChatGPT");
    expect(web.webAnswers).toBe(true);
    expect(p).toContain("Across 310 AI answers to 28 buyer questions, Zenlead was mentioned in 36% of answers; Northwind, the competitor mentioned most, in 80%.");
    expect(p).toContain("On the 2 questions that don't name Zenlead, it was mentioned in 25% of answers (Northwind: 75%).");
    expect(p).toContain("## The fix: Answer your buyers' questions on your site");
    expect(p).toContain("Use the exact buyer questions listed above as headings");
    // The questions involved, worst first, with their counts; branded questions aren't "missed".
    expect(p).toContain('"best lead generation tool for agencies": Zenlead in 0 of 6 answers; most mentioned: Northwind');
    expect(p.indexOf("best lead generation tool")).toBeLessThan(p.indexOf("cheapest email finder"));
    expect(p).not.toContain("Is Zenlead good?");
  });

  it("includes the fix kit's drafted copy verbatim, and no report-relative pointers", () => {
    const p = buildFixPrompt(c, faq);
    expect(p).toContain(faqText(r.fixkit!));
    expect(p).toContain('{"@type":"FAQPage"}');
    expect(p).toContain("(draft below)");
    expect(p).not.toMatch(/section \d|Fix kit/i);
    const facts = buildFixPrompt(c, factsFix(1));
    expect(facts).toContain("# Zenlead at a glance\n\nPricing starts at $29/month.");
    expect(facts).toContain('ChatGPT said: "Zenlead has no free plan". Correct: Zenlead has a free plan (the site says: "Start free, no card needed." on https://zenlead.io/pricing)');
    const list = buildFixPrompt(c, listicleFix(1, "Zenlead"));
    expect(list).toContain('"Best lead tools 2026" https://blog.example.com/best-lead-tools (cited 7×; mentions Northwind but not Zenlead)');
    expect(list).toContain("Subject: Zenlead for your list\n\nHi {author_first_name}, ...");
    expect(list).toContain("Don't send, post or publish anything for me");
  });

  it("states the constraints and how to verify, with the re-run", () => {
    const p = buildFixPrompt(c, robots);
    for (const rule of ["Show me every change", "wait for my OK", "Don't invent facts, claims, customers, numbers", "reviews", "Keep existing URLs working", "Ask me if something is unclear"]) expect(p).toContain(rule);
    expect(p).toContain("Technical check \"ChatGPT search crawler (OAI-SearchBot) allowed\": failed. robots.txt disallows OAI-SearchBot on /.");
    expect(p).toContain("https://zenlead.io/robots.txt no longer disallows OAI-SearchBot");
    expect(p).toContain("re-run the WhyThem check for zenlead.io");
    expect(p).toContain("Zenlead was mentioned in 36% of answers (Northwind: 80%)");
    // On-site fix: the agent may change the site; off-site rule only on off-site fixes.
    expect(p).not.toContain("Don't send, post or publish");
  });

  it("doesn't repeat a share the fix's own why already states", () => {
    const rr = report({ metrics: { ...report().metrics, sources: { share: { review: 0.17, reddit: 0.18 }, totalCitations: 1, topDomains: [], topUrls: [] } } as ViewReport["metrics"] });
    const cc = fixPromptContext(rr, null);
    const base = { tier: "A", impact: "High", effort: "Medium", phase: 60, evidence: [] as string[], how: "Do it." } as const;
    const review = buildFixPrompt(cc, { ...base, id: "review-sites", title: "Reviews", why: "Review sites made up 17% of the pages AI cited." });
    expect(review.match(/17%/g)).toHaveLength(1);
    const reddit = buildFixPrompt(cc, { ...base, id: "reddit", title: "Reddit", why: "Reddit matters." });
    expect(reddit).toContain("Reddit threads were 18% of the pages AI cited.");
  });

  it("has no marketing in it", () => {
    for (const p of Object.values(fixPrompts(r, headline))) {
      expect(p).not.toMatch(/whythem\.dev|Pro Report|Done-for-you|upgrade|discount/i);
    }
  });

  it("only uses what the report has: a Snapshot (no fix kit) gets no drafts and no draft pointers", () => {
    const snap = report({ kind: "snapshot", fixkit: null });
    const p = fixPrompts(snap, null).faq;
    expect(p).not.toContain("Drafted copy");
    expect(p).not.toMatch(/draft below|Fix kit/i);
    expect(p).not.toContain("questions that don't name"); // no headline numbers passed
  });

  it("white-label: never mentions WhyThem; the agency stands in for the re-run", () => {
    const wl = report({ whiteLabel: { agencyName: "Acme Growth" } });
    const ps = fixPrompts(wl, headline);
    for (const p of Object.values(ps)) expect(p).not.toMatch(/whythem/i);
    expect(ps.faq).toContain("ask Acme Growth to re-run the AI visibility check for zenlead.io");
    const md = fixesMarkdown(wl, headline);
    expect(md).not.toMatch(/whythem/i);
    expect(md).toContain("Acme Growth's AI visibility report");
    expect(fixesFilename(wl)).toBe("fixes-zenlead.io-2026-12-21.md");
    const anon = fixPrompts(report({ whiteLabel: {} }), headline);
    expect(anon.faq).toContain("re-run the AI visibility check for zenlead.io");
    expect(anon.faq).not.toMatch(/whythem/i);
  });

  it("free checks get nothing", () => {
    expect(hasFixPrompts("teaser")).toBe(false);
    expect(fixPrompts(report({ kind: "teaser" }), headline)).toEqual({});
    expect(hasFixPrompts("snapshot") && hasFixPrompts("pro")).toBe(true);
  });
});

describe("fixes .md download", () => {
  const r = report();
  const md = fixesMarkdown(r, headline);

  it("lists every fix in action-plan order, numbered like the plan's tasks", () => {
    const planIds = buildPlan(r).filter((t) => t.id.startsWith("fix:")).map((t) => t.id.slice(4));
    expect(fixesInPlanOrder(r.fixes).map((x) => x.fix.id)).toEqual(planIds);
    const titles = planIds.map((id) => r.fixes.find((f) => f.id === id)!.title);
    titles.forEach((t, i) => expect(md).toContain(`## ${i + 1}. ${t}`));
    expect(md.indexOf(titles[0])).toBeLessThan(md.indexOf(titles[titles.length - 1]));
  });

  it("has the brand, domain and date, and each fix's why, steps, drafts and prompt", () => {
    expect(md).toMatch(/^# Zenlead \(zenlead\.io\): AI visibility fixes/);
    expect(md).toContain("WhyThem AI visibility report dated December 21, 2026");
    for (const f of r.fixes) expect(md).toContain(buildFixPrompt(fixPromptContext(r, headline), f));
    expect(md).toContain("### Why");
    expect(md).toContain("### Steps");
    expect(md).toContain("### Drafted copy");
    expect(md.match(/### AI-agent prompt/g)).toHaveLength(r.fixes.length);
  });

  it("fences each prompt so code blocks inside it can't close it early", () => {
    // The robots fix has a ``` block inside its prompt: the prompt's own fence must be longer.
    expect(md).toContain("````text\nI want AI assistants");
    expect(fenced("a ``` b")).toBe("````text\na ``` b\n````");
    expect(fenced("plain", "json")).toBe("```json\nplain\n```");
  });

  it("names the file after the domain and the report date", () => {
    expect(fixesFilename(r)).toBe("whythem-fixes-zenlead.io-2026-12-21.md");
  });
});

describe("helpers", () => {
  it("rewrites report pointers for a standalone reader", () => {
    expect(standaloneText("Start with the most-cited pages in the outreach list (section 5). Email them (drafts in the Fix kit).", { hasDraft: false, hasList: true })).toBe(
      "Start with the most-cited pages in the outreach list (listed above). Email them.",
    );
    expect(standaloneText("Start with the outreach list (section 5).", { hasDraft: true, hasList: false })).toBe("Start with the outreach list.");
    expect(standaloneText("Read the quotes in section 2.", { hasDraft: false, hasList: false })).toBe("Read the quotes from the report.");
    expect(standaloneText("Read the quotes in section 2.", { hasDraft: false, hasList: true, listWhere: "below" })).toBe("Read the quotes listed below.");
  });
  it("comparison outline matches the fix kit's format", () => {
    expect(comparisonText({ comparisonPage: null })).toBe("");
    expect(comparisonText(report().fixkit!)).toContain("| Free plan | Yes | — |");
  });
});
