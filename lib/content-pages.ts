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
export const ARTICLES: { path: string; title: string; updated: string; summary: string }[] = [];
