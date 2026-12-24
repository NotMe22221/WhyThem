/** Issue → fix library. Ordered by evidence tier (A off-site, B technical gates, C content/facts, D hygiene). */
import type { Metrics } from "./scoring";
import { uniq, withArticle } from "./grammar";
import type { SiteAnalysis } from "@/lib/pipeline/site";
import { isListStyle, vendorBrand, type VendorBrand } from "@/lib/domains";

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
  /** Set on a competitor's own "best of" list: still listed, but pitching a rival's list rarely works. */
  note?: string;
};

/** A page on a competitor's own site (or only about one competitor) that AI cites: study it, don't pitch it. */
export type CompetitorPage = { url: string; title?: string; domain: string; brand: string; citations: number; engines: string[] };

export const VENDOR_LIST_NOTE = "Vendor's own list: low odds";

export const EVIDENCE: Record<string, { claim: string; source: string; url: string }> = {
  "g2-ai-shortlist": { claim: "51% of B2B software buyers now start their research in an AI chatbot more often than in Google (1,076 buyers, March 2026).", source: "G2 AI Search Insight Report, 2026", url: "https://learn.g2.com/g2-2026-ai-search-insight-report" },
  "sparktoro-variance": { claim: "ChatGPT and Google's AI returned the same list of brands less than 1% of the time across ~3,000 runs (Claude slightly more often).", source: "SparkToro & Gumshoe, Jan 2026", url: "https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/" },
  "surfer-api-vs-app": { claim: "API and app answers overlap only 15–24% in the brands they name.", source: "Surfer", url: "https://surfer.ai/blog/llm-scraped-ai-answers-vs-api-results" },
  "ahrefs-mentions": { claim: "Branded web mentions correlate 0.664 with AI Overview mentions, vs 0.218 for backlinks (~75K brands).", source: "Ahrefs", url: "https://ahrefs.com/blog/ai-overview-brand-correlation/" },
  "ahrefs-listicles": { claim: "“Best X” listicles are 43.8% of page types ChatGPT cites for recommendation prompts; higher placement → more recommendations.", source: "Ahrefs, Dec 2025", url: "https://ahrefs.com/blog/best-lists-research/" },
  "ahrefs-self-listicle": { claim: "Self-promotional listicles can backfire: AI may cite your list but recommend a competitor from it.", source: "Ahrefs experiment", url: "https://ahrefs.com/blog/self-promotional-content-ai-seo-experiment/" },
  "profound-citations": { claim: "Wikipedia leads ChatGPT's top-cited domains; Reddit leads Perplexity's; AI Overviews are more distributed (Reddit, YouTube, Quora).", source: "Profound, 680M citations (2024–25 data)", url: "https://www.tryprofound.com/blog/ai-platform-citation-patterns" },
  "geo-paper": { claim: "In a 2024 benchmark, adding statistics, quotations and cited sources improved visibility by up to ~40%. Not yet replicated on today's engines.", source: "GEO paper, KDD 2024", url: "https://arxiv.org/abs/2311.09735" },
  "ahrefs-brand-corr": { claim: "Across ~75K brands, YouTube mentions (~0.74) and branded web mentions (~0.66–0.71) correlated most with AI visibility; backlinks only weakly.", source: "Ahrefs, Dec 2025", url: "https://ahrefs.com/blog/ai-brand-visibility-correlations" },
  "ahrefs-schema-test": { claim: "In a controlled test, adding schema gave no measurable lift in ChatGPT or AI Mode citations, and AI Overview citations fell slightly vs controls.", source: "Ahrefs, May 2026", url: "https://ahrefs.com/blog/schema-ai-citations/" },
  "peec-domains": { claim: "Across 30M cited sources, Reddit ranked #1 or #2 on every engine; Google's AI features lean more on YouTube than on Wikipedia.", source: "Peec AI, Mar 2026", url: "https://peec.ai/blog/top-domains-cited-by-ai-search-analysis-based-on-30m-sources" },
  "seer-bing": { claim: "In a sample of ~500 citations from 100 queries, 87% of ChatGPT search citations were in Bing's top 20 results.", source: "Seer Interactive, Feb 2025", url: "https://www.seerinteractive.com/insights/87-percent-of-searchgpt-citations-match-bings-top-results" },
  "brightlocal-local": { claim: "Google Business Profile was 28.5% of AI citations for local queries.", source: "BrightLocal, Nov 2026", url: "https://www.brightlocal.com/research/local-ai-visibility-study/" },
  "openai-bots": { claim: "OAI-SearchBot must be allowed for pages to appear in ChatGPT search; GPTBot (training) is separate.", source: "OpenAI docs", url: "https://developers.openai.com/api/docs/bots" },
  "vercel-crawlers": { claim: "Major AI crawlers did not execute JavaScript in Vercel's measurement.", source: "Vercel, Dec 2024", url: "https://vercel.com/blog/the-rise-of-the-ai-crawler" },
  "google-ai-features": { claim: "AI Overviews and AI Mode need normal indexing and snippet eligibility, and the site must not be excluded via Search Console's generative AI features control; no special markup or AI files are required.", source: "Google Search Central (checked Dec 2026)", url: "https://developers.google.com/search/docs/appearance/ai-features" },
  "ahrefs-freshness": { claim: "AI-cited pages are ~25.7% fresher than pages in organic results.", source: "Ahrefs", url: "https://ahrefs.com/blog/do-ai-assistants-prefer-to-cite-fresh-content/" },
  "llms-txt-no-effect": { claim: "A study of ~300K domains found no citation effect from llms.txt.", source: "SE Ranking, Oct 2026", url: "https://seranking.com/blog/llms-txt/" },
  "schema-mixed": { claim: "Adding schema raised ChatGPT bot visits 12% (vs −3% for control pages) in one log-file test; it did not measure citations.", source: "Seer Interactive", url: "https://www.seerinteractive.com/work/case-studies/do-ai-models-reward-structured-data-testing-schema-in-geo" },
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

type CitedUrl = Metrics["sources"]["topUrls"][number];

/** Competitor brands (never the target) in the shape the vendor-page check wants. */
export function vendorBrands(metrics: Pick<Metrics, "brands">, extra: VendorBrand[] = []): VendorBrand[] {
  return [...metrics.brands.filter((b) => !b.isTarget).map((b) => ({ name: b.name, domain: b.domain, key: b.key })), ...extra];
}

/** Classifies a cited page: an independent page to pitch, a competitor's own list (pitch, low odds) or a competitor page. */
export function pageRole(u: { url: string; title?: string; type: string; domain: string }, brands: VendorBrand[]): { role: "outreach" | "vendor-list" | "competitor"; brand?: string } {
  if (u.type === "own") return { role: "outreach" };
  // Only the page's own evidence counts (its domain, its brand, its title): a stored "competitor" type alone never moves a
  // page, since older reports typed every URL on a domain from that domain's first citation.
  const brand = vendorBrand(u, brands);
  if (!brand) return { role: "outreach" };
  return isListStyle(u) ? { role: "vendor-list", brand } : { role: "competitor", brand };
}

export function outreachTargets(metrics: Metrics, pageMentions: Record<string, string[]>, targetKey = "target", brands: VendorBrand[] = vendorBrands(metrics)): OutreachTarget[] {
  return metrics.sources.topUrls
    .filter((u) => u.type !== "own")
    .map((u) => ({ u, role: pageRole(u, brands).role }))
    .filter((x) => x.role !== "competitor")
    .map(({ u, role }) => {
      const mentioned = pageMentions[u.url] ?? [];
      // A competitor's own "best of" list is still a list page: pitchable, with a warning.
      const type = role === "vendor-list" && !["listicle", "review", "news"].includes(u.type) ? "listicle" : u.type;
      const t: OutreachTarget & { includesTarget: boolean } = {
        url: u.url,
        title: u.title,
        type,
        domain: u.domain,
        citations: u.count,
        engines: u.engines,
        competitorsMentioned: mentioned.filter((k) => k !== targetKey),
        includesTarget: mentioned.includes(targetKey),
        action: ACTION[type] ?? ACTION.other,
      };
      if (role === "vendor-list") t.note = VENDOR_LIST_NOTE;
      return t;
    })
    .filter((t) => !t.includesTarget)
    // Independent pages first: a rival's own list is a long shot, whatever its citation count.
    .sort((a, b) => Number(!!a.note) - Number(!!b.note) || b.citations - a.citations || b.competitorsMentioned.length - a.competitorsMentioned.length)
    .slice(0, 20)
    .map((x) => {
      const rest: Omit<typeof x, "includesTarget"> & { includesTarget?: boolean } = { ...x };
      delete rest.includesTarget;
      return rest;
    });
}

/** Up to 10 competitor pages AI cites most (homepages, product pages, their Wikipedia/G2 pages), each with its brand. */
export function competitorPages(topUrls: CitedUrl[], brands: VendorBrand[], limit = 10): CompetitorPage[] {
  return topUrls
    .map((u) => ({ u, r: pageRole(u, brands) }))
    .filter((x) => x.r.role === "competitor")
    .sort((a, b) => b.u.count - a.u.count)
    .slice(0, limit)
    .map(({ u, r }) => ({ url: u.url, ...(u.title ? { title: u.title } : {}), domain: u.domain, brand: r.brand!, citations: u.count, engines: u.engines }));
}

/** List pages worth a pitch: independent "best of" lists, not a competitor's own list. */
export const pitchableListicles = (outreach: OutreachTarget[]) => outreach.filter((o) => o.type === "listicle" && !o.note);

export function listicleFix(n: number, brandName: string): Fix {
  return {
    id: "listicle-gap",
    tier: "A",
    title: n === 1 ? "Get onto the “best of” list AI reads most" : `Get onto the ${n} “best of” lists AI reads`,
    why: `AI engines cited ${n} comparison/listicle page${n === 1 ? " that mentions" : "s that mention"} competitors but not ${brandName}. These pages are the biggest single source type behind product recommendations.`,
    how: `Start with the most-cited pages in the outreach list (section 5). Email the author with a short, specific pitch (drafts in the Fix kit): what ${brandName} does better for the article's audience, plus a free account or data they can use. Ask for inclusion, then for placement higher in the list.`,
    impact: "High",
    effort: "Medium",
    phase: 60,
    evidence: ["ahrefs-listicles", "ahrefs-self-listicle"],
  };
}

export function factsFix(n: number): Fix {
  return {
    id: "facts",
    tier: "C",
    title: `Correct the ${n} wrong fact${n > 1 ? "s" : ""} AI repeats about you`,
    why: "AI engines stated things about you that your own site contradicts. Wrong facts get repeated across answers.",
    how: "Publish a clear “at a glance” facts page (draft in the Fix kit), make pricing and key facts explicit on your site, and update third-party profiles that repeat the error.",
    impact: "High",
    effort: "Small",
    phase: 30,
    evidence: [],
  };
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

  const listicles = pitchableListicles(outreach);
  if (listicles.length) fixes.push(listicleFix(listicles.length, brandName));
  const reviews = outreach.filter((o) => o.type === "review");
  if (reviews.length || (share.review ?? 0) > 0.08) {
    fixes.push({
      id: "review-sites",
      tier: "A",
      title: "Strengthen your review-site profiles",
      why: `Review sites made up ${pct(share.review ?? 0)} of the pages AI cited${reviews.length ? `, including ${uniq(reviews.map((r) => r.domain)).slice(0, 3).join(", ")}` : ""}.`,
      how: `${site.profile.isLocalBusiness ? "For a local business, Google Business Profile and Yelp matter most: complete them (hours, services, photos) and keep reviews coming." : "Start with the review sites AI actually cited for you (section 5). For B2B software that is usually G2 and Capterra; for consumer brands, Trustpilot."} Run a review request to recent happy customers (one short email, direct link) and respond to existing reviews.`,
      impact: "High",
      effort: "Medium",
      phase: 60,
      evidence: site.profile.isLocalBusiness ? ["brightlocal-local"] : ["profound-citations"],
    });
  }
  if ((share.reddit ?? 0) > 0.05 || outreach.some((o) => o.type === "reddit")) {
    fixes.push({
      id: "reddit",
      tier: "A",
      title: "Show up in the Reddit threads AI quotes",
      why: `Reddit was ${pct(share.reddit ?? 0)} of citations. It's a top source for Perplexity and Google's AI features; ChatGPT's use of it swings a lot, so treat it as a supporting channel.`,
      how: "Find the cited threads in section 5. Reply genuinely to the actual question, disclose you work at the company, and don't paste links in every reply. Add value first; AI picks up helpful, upvoted answers.",
      impact: "Medium",
      effort: "Medium",
      phase: 90,
      evidence: ["peec-domains"],
    });
  }
  if (leader && target && target.sov < leader.sov * 0.25) {
    fixes.push({
      id: "brand-mentions",
      tier: "A",
      title: `Close the brand-mention gap with ${leader.name}`,
      why: `${leader.name} gets ${(leader.sov / Math.max(target.sov, 0.001)).toFixed(target.sov > 0 ? 1 : 0)}× your share of AI mentions. Across ~75K brands, being mentioned around the web (and on YouTube) correlated far more with AI visibility than backlinks did.`,
      how: "Earn mentions on the sites your buyers read: partner content, podcast appearances, original data studies, customer stories on partner blogs, and digital PR around something genuinely new.",
      impact: "High",
      effort: "Large",
      phase: 90,
      evidence: ["ahrefs-brand-corr"],
    });
  }
  if ((share.wikipedia ?? 0) > 0.03) {
    fixes.push({
      id: "wikipedia",
      tier: "A",
      title: "Make sure Wikidata knows who you are",
      why: "Wikipedia/Wikidata appear among the cited sources. They matter for ChatGPT and Perplexity much more than for Google's AI features.",
      how: "Create or complete a Wikidata item for the company (official website, founding date, industry). Only pursue a Wikipedia article if you're genuinely notable, and follow conflict-of-interest rules.",
      impact: "Medium",
      effort: "Medium",
      phase: 90,
      evidence: ["profound-citations"],
    });
  }
  // YouTube: the strongest single correlate of AI visibility in Ahrefs' 75K-brand study, and a top source for Google's AI.
  if ((share.youtube ?? 0) > 0.02 || (target && target.mentionRate < 0.5)) {
    fixes.push({
      id: "youtube",
      tier: "A",
      title: "Get reviewed and compared on YouTube",
      why: `${(share.youtube ?? 0) > 0 ? `YouTube was ${pct(share.youtube ?? 0)} of citations. ` : ""}Across ~75K brands, YouTube mentions had the strongest link to AI visibility of any signal measured, and YouTube is a top source for Google's AI answers.`,
      how: `First, third-party creators: send ${brandName} to YouTubers who already review ${site.profile.category} (look for “best ${site.profile.category}” and “${topCompetitor ?? "competitor"} review” videos) and offer access or a demo. Then your own channel: a fair “${brandName} vs ${topCompetitor ?? "alternatives"}” and a “how to choose ${withArticle(site.profile.category)}” video, with the buyer question in the title and a full description.`,
      impact: "High",
      effort: "Large",
      phase: 60,
      evidence: ["ahrefs-brand-corr", "peec-domains"],
    });
  }

  // Tier B — technical gates
  const chatgpt = metrics.engines["chatgpt_app"] ?? metrics.engines["chatgpt_api"];
  if (chatgpt && chatgpt.answers > 0 && chatgpt.mentionRate < 0.3) {
    fixes.push({
      id: "bing",
      tier: "B",
      title: "Make sure Bing indexes your key pages",
      why: "ChatGPT's search results track Bing closely, and ChatGPT rarely mentioned you. Pages Bing hasn't indexed can't be cited.",
      how: "Verify your site in Bing Webmaster Tools, submit your sitemap, turn on IndexNow, and check that your homepage, pricing, product and comparison pages are indexed. Bing Webmaster Tools also reports how often your pages appear in AI answers.",
      impact: "Medium",
      effort: "Small",
      phase: 30,
      evidence: ["seer-bing"],
    });
  }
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
  // Only fixes from verified errors: the site must contradict the claim (see factAudit).
  if (args.factErrors > 0) fixes.push(factsFix(args.factErrors));
  // We couldn't list the site's pages: we don't know these pages are missing, so the fix is worded as a condition.
  const inventoryKnown = site.urlInventory.total > 0;
  if (!site.urlInventory.hasCompare && !site.urlInventory.hasAlternatives && topCompetitor)
    fixes.push(
      inventoryKnown
        ? { id: "comparison-pages", tier: "C", title: `Create an honest “${brandName} vs ${topCompetitor}” page`, why: "Buyers ask AI to compare options, and you have no comparison or alternatives pages for AI to read.", how: "Publish a fair comparison page (outline in the Fix kit): who each product is best for, a feature table with facts only, pricing, and an FAQ.", impact: "Medium", effort: "Medium", phase: 60, evidence: ["ahrefs-listicles"] }
        : { id: "comparison-pages", tier: "C", title: `Have an honest “${brandName} vs ${topCompetitor}” page`, why: `Buyers ask AI to compare options. We couldn't list your site's pages, so we can't tell whether you have one. If you don't already have a “vs ${topCompetitor}” page, AI only has your competitors' version to read.`, how: "If you don't have one yet, publish a fair comparison page (outline in the Fix kit): who each product is best for, a feature table with facts only, pricing, and an FAQ. If you do, check it covers those points.", impact: "Medium", effort: "Medium", phase: 60, evidence: ["ahrefs-listicles"] },
    );
  if (!site.urlInventory.hasFaq)
    fixes.push(
      inventoryKnown
        ? { id: "faq", tier: "C", title: "Answer your buyers' questions on your site", why: "Your site doesn't directly answer the questions buyers ask AI assistants. Pages whose headings match the question are easier for AI to find and quote; the FAQ format itself isn't what matters.", how: "Use the exact buyer questions in section 4 as headings on your product, pricing and comparison pages, each with a short, factual answer (drafts in the Fix kit). Skip generic FAQ filler.", impact: "Medium", effort: "Small", phase: 30, evidence: [] }
        : { id: "faq", tier: "C", title: "Answer your buyers' questions on your site", why: "We couldn't read your site's page list, so we can't tell whether your pages answer the questions buyers ask AI. If they don't already, pages whose headings match the question are easier for AI to find and quote; the FAQ format itself isn't what matters.", how: "If your product, pricing and comparison pages don't already use the buyer questions in section 4 as headings, add them, each with a short, factual answer (drafts in the Fix kit). Skip generic FAQ filler.", impact: "Medium", effort: "Small", phase: 30, evidence: [] },
    );
  const thin = site.pages.filter((p) => p.words > 150 && p.stats < 2);
  if (thin.length)
    fixes.push({ id: "stats-quotes", tier: "D", title: "Optional: add concrete numbers and quotes to key pages", why: `${thin.length} key page${thin.length > 1 ? "s have" : " has"} almost no statistics. A 2024 benchmark found statistics and quotes helped; it hasn't been replicated on today's engines, so treat this as good writing rather than a proven AI lever.`, how: "Add concrete numbers (customers, time saved, results), a customer quote with name and role, and links to credible sources on your homepage and product pages.", impact: "Low", effort: "Small", phase: 90, evidence: ["geo-paper"] });
  if (args.branded.sentiment != null && args.branded.sentiment < -0.15)
    fixes.push({ id: "branded-negative", tier: "C", title: "Address the criticisms AI repeats about you", why: "When buyers ask about you by name, AI answers lean negative.", how: "Read the quotes in section 2. Publish clear answers to each criticism (pricing pages, changelog, support policy) and ask happy customers for fresh reviews.", impact: "Medium", effort: "Medium", phase: 60, evidence: [] });

  // Tier D — hygiene
  if (tech["schema"]?.status === "fail")
    fixes.push({ id: "schema", tier: "D", title: "Optional: Organization structured data", why: "Hygiene only. A controlled test found no citation lift from adding schema (and a slight dip in AI Overviews), so don't expect AI gains from it.", how: "If you add it, keep it to accurate Organization JSON-LD on your homepage (snippet in the Fix kit).", impact: "Low", effort: "Small", phase: 90, evidence: ["ahrefs-schema-test", "schema-mixed"] });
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
