/**
 * Tiny grammar helpers for text built from templates around a category name ("CRM software",
 * "email marketing tool", "products and services"). They keep generated questions and fixes from
 * reading like "Recommend a products and services" or "an CRM".
 */

const SINGULAR_ENDINGS = /(ss|us|is|ics|aas|software|ware)$/i;

/** True for category names that read as plural ("products and services", "sales tools"). */
export function isPlural(noun: string) {
  const last = noun.trim().split(/\s+/).pop() ?? "";
  if (/\band\b/i.test(noun) && /s$/i.test(last)) return true;
  if (SINGULAR_ENDINGS.test(last)) return false;
  return /[a-z]s$/i.test(last);
}

/** Uncountable category names take no article: "CRM software", "marketing analytics". */
export function isMass(noun: string) {
  return /(software|ware|analytics|data|equipment|insurance|furniture|hosting)$/i.test(noun.trim());
}

/** "a" or "an" for a word, by sound for the common cases (an SEO tool, a UX agency, an hour, a unique…). */
export function article(noun: string) {
  const w = noun.trim().split(/\s+/)[0] ?? "";
  if (!w) return "a";
  // Acronyms are read letter by letter: an SEO tool, an HR platform, a CRM.
  if (/^[A-Z0-9]{2,}$/.test(w.replace(/[^A-Za-z0-9]/g, ""))) return /^[AEFHILMNORSX8]/.test(w) ? "an" : "a";
  if (/^(uni|use|usa|usu|ura|ure|eu|one|once)/i.test(w)) return "a";
  if (/^(hour|honest|honou?r|heir)/i.test(w)) return "an";
  return /^[aeiou]/i.test(w) ? "an" : "a";
}

/** "an email tool"; plural and uncountable nouns get no article ("products and services", "CRM software"). */
export function withArticle(noun: string) {
  return isPlural(noun) || isMass(noun) ? noun : `${article(noun)} ${noun}`;
}

/** Removes repeated items (case-insensitive), keeping the first spelling and order. */
export function uniq(items: string[]) {
  const seen = new Set<string>();
  return items.filter((x) => {
    const k = x.trim().toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
