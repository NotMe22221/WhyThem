/** Issue → fix library. Ordered by evidence tier (A off-site, B technical gates, C content/facts, D hygiene). */
import type { Metrics } from "./scoring";
import type { SiteAnalysis } from "@/lib/pipeline/site";

export type Fix = {
  id: string;
  tier: "A" | "B" | "C" | "D";
  title: string;
  why: string;
  how: string;
  impact: "High" | "Medium" | "Low";
  effort: "Small" | "Medium" | "Large";
  phase: 30 | 60 | 90;
  evidence: string[]; // evidence ids
};

export type OutreachTarget = {
  url: string;
  title?: string;
  type: string;
  domain: string;
  citations: number;
  engines: string[];
  competitorsMentioned: string[];
  action: string;
};

export const EVIDENCE: Record<string, { claim: string; source: string; url: string }> = {
  "g2-ai-shortlist": { claim: "50% of B2B software buyers start their buying journey in an AI chatbot; AI chat is the #1 source for building shortlists.", source: "G2 survey, Aug 2025", url: "https://learn.g2.com/ai-search-surging-for-b2b-buyers" },
  "sparktoro-variance": { claim: "The same AI recommendation list repeated less than 1% of the time across ~3,000 runs.", source: "SparkToro / Gumshoe via Search Engine Land", url: "https://searchengineland.com/ai-recommendation-lists-rarely-repeat-study-468076" },
  "surfer-api-vs-app": { claim: "API and app answers overlap only 15–24% in the brands they name.", source: "Surfer", url: "https://surfer.ai/blog/llm-scraped-ai-answers-vs-api-results" },
  "ahrefs-mentions": { claim: "Branded web mentions correlate 0.664 with AI Overview mentions, vs 0.218 for backlinks (~75K brands).", source: "Ahrefs", url: "https://ahrefs.com/blog/ai-overview-brand-correlation/" },
  "ahrefs-listicles": { claim: "“Best X” listicles are 43.8% of page types ChatGPT cites for recommendation prompts; higher placement → more recommendations.", source: "Ahrefs, Dec 2025", url: "https://ahrefs.com/blog/best-lists-research/" },
  "ahrefs-self-listicle": { claim: "Self-promotional listicles can backfire: AI may cite your list but recommend a competitor from it.", source: "Ahrefs experiment", url: "https://ahrefs.com/blog/self-promotional-content-ai-seo-experiment/" },
  "profound-citations": { claim: "Wikipedia leads ChatGPT's top-cited domains; Reddit leads Perplexity's; AI Overviews are more distributed (Reddit, YouTube, Quora).", source: "Profound, 680M citations", url: "https://www.tryprofound.com/blog/ai-platform-citation-patterns" },
  "geo-paper": { claim: "Adding statistics, quotations and cited sources improved visibility by up to ~40% in generative engines, mostly for lower-ranked sources.", source: "GEO paper, KDD 2024", url: "https://arxiv.org/abs/2311.09735" },
  "openai-bots": { claim: "OAI-SearchBot must be allowed for pages to appear in ChatGPT search; GPTBot (training) is separate.", source: "OpenAI docs", url: "https://developers.openai.com/api/docs/bots" },
  "vercel-crawlers": { claim: "Major AI crawlers did not execute JavaScript in Vercel's measurement.", source: "Vercel, Dec 2024", url: "https://vercel.com/blog/the-rise-of-the-ai-crawler" },
  "google-ai-features": { claim: "AI Overviews and AI Mode need normal indexing and snippet eligibility — no special optimization.", source: "Google Search Central", url: "https://developers.google.com/search/docs/appearance/ai-features" },
  "ahrefs-freshness": { claim: "AI-cited pages are ~25.7% fresher than pages in organic results.", source: "Ahrefs", url: "https://ahrefs.com/blog/do-ai-assistants-prefer-to-cite-fresh-content/" },
  "llms-txt-no-effect": { claim: "Large studies (~300K domains) found no citation effect from llms.txt.", source: "SE Ranking", url: "https://seranking.com/blog/llms-txt/" },
  "schema-mixed": { claim: "Schema raised AI bot crawling in one test, but a before/after study found no significant citation lift.", source: "Seer Interactive", url: "https://www.seerinteractive.com/work/case-studies/do-ai-models-reward-structured-data-testing-schema-in-geo" },
};

const ACTION: Record<string, string> = {
  listicle: "Pitch inclusion",
  review: "Claim profile & get reviews",
  reddit: "Join the thread (disclose affiliation)",
  qa: "Answer the question",
  youtube: "Pitch a review / publish a video",
  wikipedia: "Add / complete Wikidata entry",
  news: "Pitch the journalist",
  social: "Engage the author",
  other: "Ask to be included",
};

export function outreachTargets(metrics: Metrics, pageMentions: Record<string, string[]>, targetKey = "target"): OutreachTarget[] {
  return metrics.sources.topUrls
    .filter((u) => !["own", "competitor"].includes(u.type))
    .map((u) => {
      const mentioned = pageMentions[u.url] ?? [];
      return {
        url: u.url,
        title: u.title,
        type: u.type,
        domain: u.domain,
        citations: u.count,
        engines: u.engines,
        competitorsMentioned: mentioned.filter((k) => k !== targetKey),
        includesTarget: mentioned.includes(targetKey),
        action: ACTION[u.type] ?? ACTION.other,
      };
    })
    .filter((t) => !t.includesTarget)
    .sort((a, b) => b.citations - a.citations || b.competitorsMentioned.length - a.competitorsMentioned.length)
    .slice(0, 20)
    .map((x) => {
      const rest: Omit<typeof x, "includesTarget"> & { includesTarget?: boolean } = { ...x };
      delete rest.includesTarget;
      return rest;
    });
}

export function buildFixes(args: {
  metrics: Metrics;
  site: SiteAnalysis;
  brandName: string;
  topCompetitor?: string;
  outreach: OutreachTarget[];
  factErrors: number;
  branded: { sentiment: number | null };
}): Fix[] {
  const { metrics, site, brandName, topCompetitor, outreach } = args;
  const fixes: Fix[] = [];
  const share = metrics.sources.share;
  const tech = Object.fromEntries(site.tech.map((t) => [t.id, t]));
  const leader = metrics.brands.find((b) => !b.isTarget);
  const target = metrics.brands.find((b) => b.isTarget);

  const listicles = outreach.filter((o) => o.type === "listicle");
  if (listicles.length) {
    fixes.push({
      id: "listicle-gap",
      tier: "A",
      title: listicles.length === 1 ? "Get onto the “best of” list AI reads most" : `Get onto the ${listicles.length} “best of” lists AI reads`,
      why: `AI engines cited ${listicles.length} comparison/listicle pages that mention competitors but not ${brandName}. These pages are the biggest single source type behind product recommendations.`,
      how: `Start with the most-cited pages in the outreach list (section 5). Email the author with a short, specific pitch (drafts in the Fix kit): what ${brandName} does better for the article's audience, plus a free account or data they can use. Ask for inclusion, then for placement higher in the list.`,
      impact: "High",
      effort: "Medium",
      phase: 60,
      evidence: ["ahrefs-listicles", "ahrefs-self-listicle"],
    });
  }
  const reviews = outreach.filter((o) => o.type === "review");
  if (reviews.length || (share.review ?? 0) > 0.08) {
    fixes.push({
      id: "review-sites",
      tier: "A",
      title: "Strengthen your review-site profiles",
      why: `Review sites made up ${pct(share.review ?? 0)} of the pages AI cited${reviews.length ? `, including ${reviews.slice(0, 3).map((r) => r.domain).join(", ")}` : ""}.`,
      how: "Claim and complete your profiles on the cited review sites. Run a review request to recent happy customers (one short email, direct link). Respond to existing reviews.",
      impact: "High",
      effort: "Medium",
      phase: 60,
      evidence: ["profound-citations"],
    });
  }
  if ((share.reddit ?? 0) > 0.05 || outreach.some((o) => o.type === "reddit")) {
    fixes.push({
      id: "reddit",
      tier: "A",
      title: "Show up in the Reddit threads AI quotes",
      why: `Reddit was ${pct(share.reddit ?? 0)} of citations — Perplexity and Google AI Overviews lean on it heavily.`,
      how: "Find the cited threads in section 5. Reply genuinely to the actual question, disclose you work at the company, and don't paste links in every reply. Add value first; AI picks up helpful, upvoted answers.",
      impact: "Medium",
      effort: "Medium",
      phase: 90,
      evidence: ["profound-citations"],
    });
  }
  if (leader && target && target.sov < leader.sov * 0.25) {
    fixes.push({
      id: "brand-mentions",
      tier: "A",
      title: `Close the brand-mention gap with ${leader.name}`,
      why: `${leader.name} gets ${(leader.sov / Math.max(target.sov, 0.001)).toFixed(target.sov > 0 ? 1 : 0)}× your share of AI mentions. Across ~75K brands, being mentioned around the web correlated far more with AI mentions than backlinks did.`,
      how: "Earn mentions on the sites your buyers read: partner content, podcast appearances, original data studies, customer stories on partner blogs, and digital PR around something genuinely new.",
      impact: "High",
      effort: "Large",
      phase: 90,
      evidence: ["ahrefs-mentions"],
    });
  }
  if ((share.wikipedia ?? 0) > 0.03) {
    fixes.push({
      id: "wikipedia",
      tier: "A",
      title: "Make sure Wikidata knows who you are",
      why: "Wikipedia/Wikidata appear among the cited sources — ChatGPT in particular leans on them.",
      how: "Create or complete a Wikidata item for the company (official website, founding date, industry). Only pursue a Wikipedia article if you're genuinely notable, and follow conflict-of-interest rules.",
      impact: "Medium",
      effort: "Medium",
      phase: 90,
      evidence: ["profound-citations"],
    });
  }
  if ((share.youtube ?? 0) > 0.04) {
    fixes.push({
      id: "youtube",
      tier: "A",
      title: "Publish comparison and explainer videos",
      why: `YouTube was ${pct(share.youtube ?? 0)} of citations.`,
      how: `Publish a short “${brandName} vs ${topCompetitor ?? "alternatives"}” and a “how to choose a ${site.profile.category}” video with clear titles and descriptions.`,
      impact: "Medium",
      effort: "Large",
      phase: 90,
      evidence: ["profound-citations"],
    });
  }

  // Tier B — technical gates
  if (tech["oai-searchbot"]?.status === "fail")
    fixes.push({ id: "robots-oai", tier: "B", title: "Unblock ChatGPT's search crawler (OAI-SearchBot)", why: "Your robots.txt blocks OAI-SearchBot, so ChatGPT search can't show your pages.", how: "Add to robots.txt:\n```\nUser-agent: OAI-SearchBot\nAllow: /\n```\nBlocking GPTBot (model training) is a separate choice.", impact: "High", effort: "Small", phase: 30, evidence: ["openai-bots"] });
  if (tech["perplexitybot"]?.status === "fail")
    fixes.push({ id: "robots-pplx", tier: "B", title: "Unblock PerplexityBot", why: "Your robots.txt blocks Perplexity's crawler.", how: "Add to robots.txt:\n```\nUser-agent: PerplexityBot\nAllow: /\n```", impact: "High", effort: "Small", phase: 30, evidence: [] });
  if (tech["claudebot"]?.status === "fail")
    fixes.push({ id: "robots-claude", tier: "B", title: "Unblock Claude's crawlers", why: "Your robots.txt blocks Anthropic's crawlers.", how: "Allow `Claude-SearchBot` (and `ClaudeBot` if you're comfortable with training use) in robots.txt.", impact: "Medium", effort: "Small", phase: 30, evidence: [] });
  if (tech["googlebot"]?.status === "fail" || tech["snippets"]?.status === "fail")
    fixes.push({ id: "indexing", tier: "B", title: "Remove indexing / snippet restrictions", why: "Google's AI features use normal indexing and snippet eligibility. A key page is blocked or marked noindex/nosnippet.", how: "Remove `noindex`, `nosnippet` and `max-snippet:0` from key pages and make sure Googlebot isn't disallowed.", impact: "High", effort: "Small", phase: 30, evidence: ["google-ai-features"] });
  if (tech["js"]?.status === "fail")
    fixes.push({ id: "js-render", tier: "B", title: "Serve your key content without JavaScript", why: "Your homepage text appears to load via JavaScript. Most AI crawlers don't run JavaScript, so they may see an almost empty page.", how: "Server-render or pre-render your homepage, pricing and product pages (SSR/SSG). Check by viewing the page source: your headline and product copy should be in the HTML.", impact: "High", effort: "Medium", phase: 30, evidence: ["vercel-crawlers"] });

  // Tier C — facts & content
  if (args.factErrors > 0)
    fixes.push({ id: "facts", tier: "C", title: `Correct the ${args.factErrors} wrong fact${args.factErrors > 1 ? "s" : ""} AI repeats about you`, why: "AI engines stated things about you that your own site contradicts. Wrong facts get repeated across answers.", how: "Publish a clear “at a glance” facts page (draft in the Fix kit), make pricing and key facts explicit on your site, and update third-party profiles that repeat the error.", impact: "High", effort: "Small", phase: 30, evidence: [] });
  if (!site.urlInventory.hasCompare && !site.urlInventory.hasAlternatives && topCompetitor)
    fixes.push({ id: "comparison-pages", tier: "C", title: `Create an honest “${brandName} vs ${topCompetitor}” page`, why: "Buyers ask AI to compare options, and you have no comparison or alternatives pages for AI to read.", how: "Publish a fair comparison page (outline in the Fix kit): who each product is best for, a feature table with facts only, pricing, and an FAQ.", impact: "Medium", effort: "Medium", phase: 60, evidence: ["ahrefs-listicles"] });
  if (!site.urlInventory.hasFaq)
    fixes.push({ id: "faq", tier: "C", title: "Answer your buyers' questions on your site", why: "You don't have an FAQ that answers the questions buyers ask AI assistants.", how: "Add an FAQ that answers the exact buyer questions in section 4 — concrete, factual, 40–80 words each (drafts in the Fix kit).", impact: "Medium", effort: "Small", phase: 30, evidence: ["geo-paper"] });
  const thin = site.pages.filter((p) => p.words > 150 && p.stats < 2);
  if (thin.length)
    fixes.push({ id: "stats-quotes", tier: "C", title: "Add numbers, quotes and sources to key pages", why: `${thin.length} key page${thin.length > 1 ? "s have" : " has"} almost no statistics. In the GEO study, adding statistics, quotations and cited sources lifted visibility by up to ~40%, mostly for pages that weren't already top-ranked.`, how: "Add concrete numbers (customers, time saved, results), a customer quote with name and role, and links to credible sources on your homepage and product pages.", impact: "Medium", effort: "Small", phase: 30, evidence: ["geo-paper"] });
  if (args.branded.sentiment != null && args.branded.sentiment < -0.15)
    fixes.push({ id: "branded-negative", tier: "C", title: "Address the criticisms AI repeats about you", why: "When buyers ask about you by name, AI answers lean negative.", how: "Read the quotes in section 2. Publish clear answers to each criticism (pricing pages, changelog, support policy) and ask happy customers for fresh reviews.", impact: "Medium", effort: "Medium", phase: 60, evidence: [] });

  // Tier D — hygiene
  if (tech["schema"]?.status === "fail")
    fixes.push({ id: "schema", tier: "D", title: "Optional: add Organization and FAQ structured data", why: "Nice-to-have hygiene. Studies found no significant citation lift from schema alone.", how: "Add Organization JSON-LD to your homepage and FAQPage JSON-LD to your FAQ (snippet in the Fix kit).", impact: "Low", effort: "Small", phase: 90, evidence: ["schema-mixed"] });
  if (tech["llms-txt"]?.status === "fail")
    fixes.push({ id: "llms-txt", tier: "D", title: "Optional: llms.txt", why: "Hygiene only — large studies found no measurable citation effect. Don't prioritise it.", how: "If you add one, list your key pages with one-line descriptions.", impact: "Low", effort: "Small", phase: 90, evidence: ["llms-txt-no-effect"] });

  const tierRank = { A: 0, B: 1, C: 2, D: 3 } as const;
  const impactRank = { High: 0, Medium: 1, Low: 2 } as const;
  const effortRank = { Small: 0, Medium: 1, Large: 2 } as const;
  // Technical blockers are binary and cheap: surface them first among top fixes when present.
  return fixes.sort((a, b) => {
    const blockA = a.tier === "B" && a.impact === "High" ? -1 : 0;
    const blockB = b.tier === "B" && b.impact === "High" ? -1 : 0;
    return blockA - blockB || tierRank[a.tier] - tierRank[b.tier] || impactRank[a.impact] - impactRank[b.impact] || effortRank[a.effort] - effortRank[b.effort];
  });
}

function pct(x: number) {
  return `${Math.round(x * 100)}%`;
}
