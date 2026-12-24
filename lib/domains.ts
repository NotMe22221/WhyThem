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
/** Platforms and publishers: never read as a vendor's own site from a page title. */
const PLATFORMS = new Set([...REVIEW, ...NEWS, ...SOCIAL, "reddit.com", "youtube.com", "youtu.be", "wikipedia.org", "wikidata.org", "quora.com", "stackexchange.com", "stackoverflow.com", "github.com", "indiehackers.com", "news.ycombinator.com", "ycombinator.com", "dev.to", "hashnode.com", "hackernoon.com"]);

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

/* ---------- Vendor pages (a competitor's own site, or a page that is only about one competitor) ---------- */

export type VendorBrand = { name: string; domain?: string | null; key?: string | null };
export type PageRef = { url: string; title?: string | null; type?: string; domain?: string };

/** Lower-case letters and digits only: "Builder.io" → "builderio", "v0" → "v0". */
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A "best of" list, comparison, review roundup or alternatives page (title or URL). */
export const LIST_STYLE_RE = /\b(best|top[\s-]?\d+|\d+\s+(?:best|top)|alternatives?|vs\.?|versus|compared|comparisons?|reviews?|reviewed|ranked|rankings?|picks|roundup|tested)\b/i;

export function isListStyle(page: PageRef) {
  let path = "";
  try {
    path = decodeURIComponent(new URL(page.url).pathname).replace(/[-_/]+/g, " ");
  } catch {}
  return LIST_STYLE_RE.test(`${page.title ?? ""} ${path}`);
}

/** Every spelling a brand's own domain label could take: name, name without a TLD ("Builder.io" → "builder"), key, domain label. */
function brandTokens(b: VendorBrand): string[] {
  const out = new Set<string>();
  const add = (x?: string | null) => {
    const c = x ? compact(x) : "";
    if (c.length >= 2) out.add(c);
  };
  add(b.name);
  add(b.name.replace(/\.[a-z]{2,6}$/i, ""));
  add(b.name.replace(/,?\s+(inc|llc|ltd|co|corp|gmbh|software|app|hq|ai)\.?$/i, ""));
  add(b.key);
  if (b.domain) add(b.domain.split(".")[0]);
  return [...out];
}

function pathSegments(url: string): string[] | null {
  try {
    return new URL(url).pathname.split("/").filter(Boolean);
  } catch {
    return null;
  }
}

const TITLE_SEP = /\s+[|–—-]\s+|:\s+/;
const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The brand a vendor-style page title names: "Visit v0" → "v0", "FlutterFlow website" → "FlutterFlow", "Base44 | tagline" → "Base44". */
function vendorTitleBrand(title: string, label: string, tokens: Set<string>): string | null {
  const t = title.trim();
  const visit = t.match(/^visit\s+(.{2,40})$/i);
  if (visit) return visit[1].trim();
  const site = t.match(/^(.{2,40}?)\s+(?:official\s+)?(?:web\s?site|homepage|home page)$/i);
  if (site) return site[1].trim();
  if (/^(official\s+)?(web\s?site|homepage|home)$/i.test(t)) return titleCase(label);
  if (compact(t) === compact(label) || tokens.has(compact(t))) return t;
  const parts = t.split(TITLE_SEP).map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) {
    const hit = parts.find((p) => compact(p) === compact(label) || tokens.has(compact(p)));
    if (hit) return hit;
  }
  return null;
}

/**
 * The competitor a page belongs to, or null when it's an independent page worth pitching. A page is a vendor page when:
 * - its registrable domain (subdomains included) is a tracked or discovered competitor's domain;
 * - its domain label is a tracked brand's name ("v0.app" ↔ v0, "softr.io" ↔ Softr), whatever its real domain;
 * - it's a homepage or top-level product page titled like a vendor site ("Visit X", "X website", "X | tagline");
 * - it's a Wikipedia article or G2 product page about one competitor.
 * The title rule can name a brand nobody tracks ("supabase.com" titled "Website"); `knownOnly` ignores those, for callers
 * that type citations or whole domains. Platforms and publishers (Product Hunt, G2, Medium…) are never read from a title.
 * Pure: also used at view time to clean reports stored before this check existed.
 */
export function vendorBrand(page: PageRef, brands: VendorBrand[], opts: { knownOnly?: boolean } = {}): string | null {
  const d = page.domain || domainOfUrl(page.url);
  if (!d) return null;
  const label = d.split(".")[0];
  const segs = pathSegments(page.url) ?? [];
  const tokenOf = new Map<string, string>();
  for (const b of brands) for (const t of brandTokens(b)) if (!tokenOf.has(t)) tokenOf.set(t, b.name);
  const byDomain = brands.find((b) => b.domain && domainOfUrl(`https://${b.domain}`) === d);
  if (byDomain) return byDomain.name;
  const byLabel = tokenOf.get(compact(label));
  if (byLabel) return byLabel;
  // One competitor's Wikipedia article or G2 product page.
  if (d === "wikipedia.org" && segs[0] === "wiki" && segs[1]) {
    const subject = decodeURIComponent(segs[1]).replace(/_\((company|software|website|app|brand)\)$/i, "");
    return tokenOf.get(compact(subject)) ?? null;
  }
  if (d === "g2.com" && segs[0] === "products" && segs[1]) return tokenOf.get(compact(segs[1])) ?? null;
  // Homepages and top-level product pages that read like a vendor's own site.
  // Never on a platform or publisher (Product Hunt, G2, Medium, TechCrunch…): their homepage is not a vendor's site.
  if (["own", "reddit", "review", "wikipedia", "youtube", "qa", "news", "social"].includes(page.type ?? "") || PLATFORMS.has(d)) return null;
  if (isListStyle(page) || segs.length > 1 || /^(blog|news|articles?|resources|guides?|posts?)$/i.test(segs[0] ?? "")) return null;
  const fromTitle = page.title ? vendorTitleBrand(page.title, label, new Set(tokenOf.keys())) : null;
  if (!fromTitle) return null;
  const known = tokenOf.get(compact(fromTitle));
  // An untracked brand read from the title ("Website", "X | tagline") only classifies this one page: callers that type
  // a whole domain or count citations ask for known brands only.
  return known ?? (opts.knownOnly ? null : fromTitle);
}

export function isVendorPage(page: PageRef, brands: VendorBrand[]) {
  return vendorBrand(page, brands) != null;
}
