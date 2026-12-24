import { parse } from "tldts";

/**
 * Registrable domain of a host. Hosting-platform subdomains listed in the
 * private section of the Public Suffix List (mystore.myshopify.com,
 * my-app.vercel.app, janedoe.github.io, studio.webflow.io, mybiz.wixsite.com…)
 * stay as the full host instead of collapsing to the platform. The platform's
 * own host ("vercel.app") still resolves to itself.
 */
function registrable(host: string) {
  const p = parse(host, { allowPrivateDomains: true });
  if (p.domain) return p;
  return parse(host);
}

/** Normalize user input ("https://www.Acme.com/pricing") → registrable domain ("acme.com"). */
export function normalizeDomain(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  const withProto = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  let host: string;
  try {
    host = new URL(withProto).hostname;
  } catch {
    return null;
  }
  const p = registrable(host);
  if (!p.domain || p.isIp || !(p.isIcann || p.isPrivate)) return null;
  if (["localhost", "example.com", "example.org", "test.com"].includes(p.domain)) return null;
  return p.domain;
}

export function domainOfUrl(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return registrable(host).domain ?? host.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export type SourceType =
  | "listicle"
  | "reddit"
  | "review"
  | "wikipedia"
  | "youtube"
  | "qa"
  | "social"
  | "news"
  | "competitor"
  | "own"
  | "other";

const REVIEW = ["g2.com", "capterra.com", "trustpilot.com", "yelp.com", "tripadvisor.com", "getapp.com", "trustradius.com", "softwareadvice.com", "producthunt.com", "sitejabber.com", "bbb.org"];
const NEWS = ["forbes.com", "techcrunch.com", "businessinsider.com", "nytimes.com", "theverge.com", "cnbc.com", "wsj.com", "bloomberg.com", "reuters.com", "zdnet.com", "pcmag.com", "techradar.com", "cnet.com", "wired.com", "inc.com", "entrepreneur.com", "fastcompany.com", "bbc.com", "theguardian.com", "tomsguide.com"];
const SOCIAL = ["linkedin.com", "medium.com", "substack.com", "x.com", "twitter.com", "facebook.com", "instagram.com", "tiktok.com"];

export function classifySource(
  url: string,
  title: string | undefined,
  ownDomain: string,
  competitorDomains: string[],
): SourceType {
  const d = domainOfUrl(url);
  if (!d) return "other";
  if (d === ownDomain) return "own";
  if (competitorDomains.includes(d)) return "competitor";
  if (d === "reddit.com") return "reddit";
  if (d === "youtube.com" || d === "youtu.be") return "youtube";
  if (d === "wikipedia.org" || d === "wikidata.org") return "wikipedia";
  if (d === "quora.com" || d === "stackexchange.com" || d === "stackoverflow.com") return "qa";
  if (REVIEW.includes(d)) return "review";
  const hay = `${url} ${title ?? ""}`.toLowerCase();
  if (/\b(best|top[\s-]?\d+|alternatives?|vs\.?|versus|compared|comparison|review(s|ed)?)\b/.test(hay)) return "listicle";
  if (SOCIAL.includes(d)) return "social";
  if (NEWS.includes(d)) return "news";
  return "other";
}

export const SOURCE_LABELS: Record<SourceType, string> = {
  listicle: "Listicles & comparisons",
  reddit: "Reddit",
  review: "Review sites",
  wikipedia: "Wikipedia",
  youtube: "YouTube",
  qa: "Q&A sites",
  social: "Social & blog platforms",
  news: "News & press",
  competitor: "Competitor sites",
  own: "Your site",
  other: "Other",
};
