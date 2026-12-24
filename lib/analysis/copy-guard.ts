/**
 * Guards for model-written copy that customers read (fix kit, summary, fact checks, pitch emails). Pure, unit-tested.
 *
 * - Pipeline wording ("the provided facts") must never reach a customer: the writer retries once, then strips the sentence.
 * - A "wrong fact" whose correction only says the site doesn't mention something is not an error (it's unconfirmed).
 * - Quotes lose citation markers and bare domains glued to the end ("…exportable code.www.zite.com").
 */

/** Wording that exposes how we prompted the model. */
export const LEAK_RE = /provided facts|supplied facts|site facts|the facts (given|above)/i;

/** A "correction" that only says the site is silent: unconfirmed, never wrong. */
export const NOT_STATED_RE = /(does not|doesn't) (list|mention|state)|not (stated|provided|mentioned)/i;

/** True if any string inside the value (deep) contains leaked pipeline wording. JSON-LD copies are skipped. */
export function hasLeak(value: unknown): boolean {
  if (typeof value === "string") return LEAK_RE.test(value);
  if (Array.isArray(value)) return value.some(hasLeak);
  if (value && typeof value === "object") return Object.entries(value).some(([k, v]) => !k.endsWith("JsonLd") && hasLeak(v));
  return false;
}

const LEAK_PAREN = new RegExp(`\\s*\\((?:[^()]*?)(?:${LEAK_RE.source})(?:[^()]*?)\\)`, "gi");
const LEAK_CLAUSE = new RegExp(`,\\s*(?:as\\s+|based\\s+on\\s+|according\\s+to\\s+|per\\s+)[^,.;]*?(?:${LEAK_RE.source})[^,.;]*`, "gi");

/** Removes leaked wording from one string: a parenthetical or trailing clause if that's all it is, else the whole sentence. */
export function stripLeakText(text: string): string {
  if (!LEAK_RE.test(text)) return text;
  const lines = text.split("\n").map((line) => {
    if (!LEAK_RE.test(line)) return line;
    const fixed = line.replace(LEAK_PAREN, "").replace(LEAK_CLAUSE, "");
    if (!LEAK_RE.test(fixed)) return fixed;
    const lead = fixed.match(/^\s*(?:[-*•>]|\d+[.)]|#{1,6})?\s*/)?.[0] ?? "";
    const sentences = fixed.slice(lead.length).match(/[^.!?]+(?:[.!?]+["”’)]*|$)\s*/g) ?? [];
    const kept = sentences.filter((s) => !LEAK_RE.test(s)).join("").trim();
    return kept ? `${lead}${kept}` : null;
  });
  return lines
    .filter((l): l is string => l !== null)
    .join("\n")
    .replace(/[ \t]+([.,;:])/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Deep copy with leaked wording stripped from every string (JSON-LD keys are left to the caller to rebuild). */
export function stripLeaks<T>(value: T): T {
  if (typeof value === "string") return stripLeakText(value) as T;
  if (Array.isArray(value)) return value.map((v) => stripLeaks(v)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k.endsWith("JsonLd") ? v : stripLeaks(v)])) as T;
  }
  return value;
}

/**
 * Cleans a quote shown as "what AI said": drops citation markers ([1], 【3†source】, (source)) and a bare domain
 * glued to the end or added after the last sentence ("…exportable code.www.zite.com" → "…exportable code.").
 */
export function cleanQuote(q: string): string {
  let out = q
    .replace(/【[^】]*】/g, "")
    .replace(/\s*\[(?:\d+(?:\s*[,–-]\s*\d+)*|source|citation needed)\]/gi, "")
    .replace(/\s*\((?:source|sources|citation)\)/gi, "")
    .trim();
  const DOMAIN = String.raw`(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?`;
  // Glued straight onto the sentence's full stop: "code.www.zite.com" (no space, so it can't be a real sentence).
  out = out.replace(new RegExp(String.raw`([.!?])(?:${DOMAIN})$`, "i"), "$1");
  // A link left after the last sentence: "…code. www.zite.com" / "…code. https://zite.com/x".
  out = out.replace(new RegExp(String.raw`([.!?])\s+(?:https?:\/\/\S+|www\.\S+)$`, "i"), "$1");
  // Glued without punctuation: "exportable codewww.zite.com".
  out = out.replace(/([a-z])(?:https?:\/\/|www\.)\S+$/i, "$1");
  return out.replace(/\s+/g, " ").trim();
}

/** Lower-case, markdown-free, whitespace-collapsed text for "is this quote really on the page?" checks. */
export function normalizeForMatch(s: string) {
  return s
    .toLowerCase()
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[‘’`´]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[*_#>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The page whose text contains the quote (normalised), or null. Trailing punctuation is ignored. */
export function findQuote(quote: string, pages: { url: string; text: string }[]): { url: string } | null {
  const q = normalizeForMatch(quote).replace(/^["'\s]+|["'.\s]+$/g, "");
  if (q.length < 12) return null;
  const hit = pages.find((p) => normalizeForMatch(p.text).includes(q));
  return hit ? { url: hit.url } : null;
}
