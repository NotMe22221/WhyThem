/** Deterministic brand detection in AI answers. Pure — unit tested. */

export type TrackedBrand = {
  key: string; // "target" or competitor slug
  name: string;
  domain: string;
  aliases?: string[];
  isTarget?: boolean;
};

export type BrandHit = { key: string; index: number };

const COMMON_WORDS = new Set([
  "notion", "monday", "slack", "zoom", "box", "square", "stripe", "apple", "amazon", "target", "gap", "shopify",
  "close", "front", "help", "copper", "pipe", "linear", "loom", "mailchimp", "canva", "bolt", "ramp", "brex",
]);

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function domainLabel(domain: string) {
  return domain.split(".")[0];
}

export function buildPatterns(b: TrackedBrand): RegExp[] {
  const names = new Set<string>();
  const add = (n?: string) => {
    if (!n) return;
    const t = n.trim();
    if (t.length < 2) return;
    names.add(t);
    // "HubSpot CRM" → also "HubSpot"; "Acme, Inc." → "Acme"
    const base = t.replace(/,?\s+(inc|llc|ltd|co|corp|gmbh|software|app|hq|ai)\.?$/i, "").trim();
    if (base.length >= 2) names.add(base);
    // CamelCase "HubSpot" → "Hub Spot"
    const spaced = base.replace(/([a-z])([A-Z])/g, "$1 $2");
    if (spaced !== base) names.add(spaced);
  };
  add(b.name);
  b.aliases?.forEach(add);
  const pats: RegExp[] = [];
  for (const n of names) {
    const flexible = escapeRe(n).replace(/\\?\s+/g, "[\\s-]?");
    pats.push(new RegExp(`(?<![\\w.-])${flexible}(?:'s|’s|s)?(?![\\w-])`, "i"));
  }
  // Domain mention e.g. "hubspot.com"
  pats.push(new RegExp(`(?<![\\w-])${escapeRe(b.domain)}(?![\\w-])`, "i"));
  // Domain label as a word if distinctive (e.g. "pipedrive"), case-insensitive
  const label = domainLabel(b.domain);
  if (label.length >= 5 && !COMMON_WORDS.has(label.toLowerCase())) {
    pats.push(new RegExp(`(?<![\\w-])${escapeRe(label)}(?![\\w-])`, "i"));
  }
  return pats;
}

function isAmbiguous(b: TrackedBrand) {
  return COMMON_WORDS.has(b.name.trim().toLowerCase());
}

/**
 * Returns brands found in `text`, ordered by first appearance.
 * Ambiguous single-word names ("Notion", "Monday") require a capitalized match or domain mention.
 */
export function findBrands(text: string, brands: TrackedBrand[]): BrandHit[] {
  const hits: BrandHit[] = [];
  for (const b of brands) {
    let best = -1;
    for (const re of buildPatterns(b)) {
      const m = re.exec(text);
      if (!m) continue;
      if (isAmbiguous(b) && !m[0].includes(".")) {
        // require capitalization as written in the brand name
        if (m[0][0] !== m[0][0].toUpperCase()) continue;
      }
      if (best === -1 || m.index < best) best = m.index;
    }
    if (best >= 0) hits.push({ key: b.key, index: best });
  }
  return hits.sort((a, b) => a.index - b.index);
}

export function slugKey(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "brand";
}
