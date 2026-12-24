/**
 * Public, indexable pages and the date their content last changed (used by the sitemap and llms.txt).
 * Bump a date only when that page's content really changes.
 */
export const PUBLIC_PAGES: { path: string; title: string; updated: string; llms?: string }[] = [
  { path: "/", title: "Free AI visibility check", updated: "2026-12-23", llms: "Free 60-second check: 5 buyer questions on ChatGPT and Perplexity, who they recommend instead of you." },
  { path: "/pricing", title: "Pricing", updated: "2026-12-23", llms: "One-time prices: Snapshot, Pro Report, done-for-you and agency packs." },
  { path: "/sample", title: "Sample report", updated: "2026-12-22", llms: "A complete Pro Report on a real company, with every raw AI answer." },
  { path: "/methodology", title: "Methodology", updated: "2026-12-23", llms: "How questions are chosen, how each engine is queried, how scores and confidence ranges are computed, and the evidence behind each recommendation." },
  { path: "/agencies", title: "For agencies", updated: "2026-12-23", llms: "White-label reports for agencies, packs of 3, 10 or 25." },
  { path: "/about", title: "About WhyThem", updated: "2026-12-23", llms: "Who makes WhyThem, how it makes money, independence, contact." },
  { path: "/legal/terms", title: "Terms of service", updated: "2026-12-22" },
  { path: "/legal/privacy", title: "Privacy policy", updated: "2026-12-22" },
  { path: "/legal/refunds", title: "Refund policy", updated: "2026-12-22", llms: "7-day money-back guarantee, no questions asked." },
];

/** Guides and research pages (answer-first articles). Added here when they are published. */
export const ARTICLES: { path: string; title: string; short: string; updated: string; summary: string }[] = [
  { path: "/free-ai-visibility-checker", title: "Free AI visibility checker: see who AI recommends instead of you", short: "Free AI visibility checker", updated: "2026-12-23", summary: "What the free 60-second check measures, how to read the result, and how it compares with other free checkers." },
  { path: "/guides/check-if-chatgpt-recommends-your-brand", title: "How do I check if ChatGPT recommends my brand?", short: "Check if ChatGPT recommends you", updated: "2026-12-23", summary: "A free by-hand method: unbranded buyer questions, a clean session with search on, 3 runs each, and a tracking table." },
  { path: "/why-ai-recommends-your-competitor", title: "Why does ChatGPT recommend my competitor? What the research says", short: "Why AI recommends your competitor", updated: "2026-12-23", summary: "What AI assistants read before recommending a brand, the reasons competitors win, and what to fix first, ranked by evidence." },
  { path: "/ai-visibility-audit-cost", title: "What does an AI visibility (GEO) audit cost in 2026?", short: "What a GEO audit costs", updated: "2026-12-23", summary: "Price bands for AI visibility audits and monitoring tools, what each level includes, and how to judge any audit." },
  { path: "/compare", title: "AI visibility tools compared: Profound, Peec AI, Otterly", short: "AI visibility tools compared", updated: "2026-12-23", summary: "One-time report or monitoring subscription: pricing model, engines, raw answers and fixes compared, as of December 2026." },
  { path: "/research/llms-txt-schema-evidence", title: "Does llms.txt work? What the evidence says (December 2026)", short: "Does llms.txt work?", updated: "2026-12-23", summary: "The studies on llms.txt and schema markup and AI citations, with sample sizes and dates, and what correlates instead." },
];
