/**
 * View-time cleanup for reports stored before the Dec 2026 evidence fixes (the live /sample and every existing report),
 * so they read right without a re-run. Pure, unit-tested. New reports already store clean data and pass through as is:
 * each step only runs when the stored report lacks the field the new pipeline writes.
 */
import type { Fix, OutreachTarget, CompetitorPage } from "./recommendations";
import { competitorPages, factsFix, listicleFix, pageRole, pitchableListicles, VENDOR_LIST_NOTE, vendorBrands } from "./recommendations";
import { cleanQuote, hasLeak, NOT_STATED_RE, stripLeaks, stripLeakText } from "./copy-guard";
import type { VendorBrand } from "@/lib/domains";
import type { Metrics } from "./scoring";
import { firstPlanFix, templateSummary } from "./summary-template";

type FactErrorLike = { claim: string; truth: string; engine: string; sourceUrl: string | null; siteQuote?: string; siteUrl?: string };
type QuoteSetLike = { aboutYou: { quote: string }[]; insteadOfYou: { quote: string }[] };
type FixKitLike = { faq?: { q: string; a: string }[]; pitchEmails?: { to: string; subject: string; body: string }[]; faqJsonLd?: string };

export type StoredLike = Pick<Metrics, "brands" | "sources"> & {
  overall?: Metrics["overall"];
  outreach: OutreachTarget[];
  factErrors: FactErrorLike[];
  quotes?: QuoteSetLike;
  site?: { brandName?: string };
  competitorPages?: CompetitorPage[];
  unconfirmedClaims?: { claim: string; engine: string }[];
};

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * True if a pitch draft is addressed to the page with this title. The writer sets `to` to the article title, sometimes as
 * "Site: title", so only an exact title or a "…: title" suffix counts: a vendor homepage titled "Website" or "WeWeb"
 * must not take the pitch to "Website Planet: Best no-code app builders" or "Best WeWeb alternatives" with it.
 */
export function pitchIsFor(to: string, title: string) {
  const a = squash(to);
  const b = squash(title);
  return !!b && (a === b || a.endsWith(`: ${b}`));
}

/** The new pipeline's outreach split, applied to a stored outreach list: vendor pages out, a rival's own list flagged. */
export function splitStoredOutreach(outreach: OutreachTarget[], brands: VendorBrand[]): { outreach: OutreachTarget[]; moved: OutreachTarget[] } {
  const keep: OutreachTarget[] = [];
  const moved: OutreachTarget[] = [];
  for (const o of outreach) {
    const role = pageRole(o, brands).role;
    if (role === "competitor") moved.push(o);
    else if (role === "vendor-list") keep.push({ ...o, type: ["listicle", "review", "news"].includes(o.type) ? o.type : "listicle", action: "Pitch inclusion", note: VENDOR_LIST_NOTE });
    else keep.push(o);
  }
  keep.sort((a, b) => Number(!!a.note) - Number(!!b.note) || b.citations - a.citations);
  return { outreach: keep, moved };
}

/** "Not stated on the site" is not a wrong fact: split stored errors into verified ones and unconfirmed claims. */
export function splitStoredFacts(errors: FactErrorLike[]) {
  const keep = errors.filter((e) => !NOT_STATED_RE.test(e.truth) && !(e.siteQuote && NOT_STATED_RE.test(e.siteQuote)));
  const dropped = errors.filter((e) => !keep.includes(e));
  return {
    errors: keep.map((e) => ({ ...e, truth: stripLeakText(e.truth) || e.siteQuote || e.truth })),
    unconfirmed: dropped.map((e) => ({ claim: e.claim, engine: e.engine })),
  };
}

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const numRe = (n: number) => {
  const word = Object.entries(NUM_WORDS).find(([, v]) => v === n)?.[0];
  return word ? `(?:${n}|${word})` : `${n}`;
};

type Counts = { facts?: [number, number]; lists?: [number, number]; pages?: [number, number] };
type CountRule = { re: string; now: number; rewrite: (now: number, groups: string[]) => string };

/** Lower-cases a leading word for mid-sentence use, but never an acronym or a name like "YouTube" ("FAQ" stays). */
const lcFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
/** Sentence boundaries: a terminator, then space, then a capital, digit or opening quote ("Builder.io" never splits). */
const SENTENCE_SPLIT = /(?<=[.!?]["”’)]?)\s+(?=["“A-Z0-9])/;

function countRules(c: Counts): CountRule[] {
  const rules: CountRule[] = [];
  if (c.pages && c.pages[0] !== c.pages[1]) {
    // The template's "We found 20 frequently cited pages that mention competitors but not you."
    rules.push({
      re: `\\b${numRe(c.pages[0])} (frequently cited|outreach) (pages?|targets?)( that mentions?)?`,
      now: c.pages[1],
      rewrite: (now, [adj, noun, that]) => {
        const one = now === 1;
        return `${now} ${adj} ${noun.replace(/s$/, "") + (one ? "" : "s")}${that ? (one ? " that mentions" : " that mention") : ""}`;
      },
    });
  }
  if (c.facts && c.facts[0] !== c.facts[1]) {
    rules.push({ re: `\\b${numRe(c.facts[0])} (wrong|incorrect) facts?\\b`, now: c.facts[1], rewrite: (now, [adj]) => `${now} ${adj} fact${now === 1 ? "" : "s"}` });
  }
  if (c.lists && c.lists[0] !== c.lists[1]) {
    rules.push({ re: `\\b${numRe(c.lists[0])} (["“]best of["”]) lists?`, now: c.lists[1], rewrite: (now, [q]) => `${now} ${q} list${now === 1 ? "" : "s"}` });
  }
  return rules;
}

const recount = (text: string, rules: CountRule[]) =>
  rules.reduce((t, r) => t.replace(new RegExp(r.re, "gi"), (...m: unknown[]) => r.rewrite(r.now, (m.slice(1, -2) as (string | undefined)[]).map((g) => g ?? ""))), text);

/** A sentence that reads as one: capitalised, long enough, not ending in a dangling colon or comma. */
const wellFormed = (s: string) => /^["“(]?[A-Z0-9]/.test(s) && s.length >= 12 && !/[:,;]\s*[.!?]?["”’)]?$/.test(s);

/**
 * The sentence without the list item or trailing clause that carries a count now zero ("…, and correct the 2 wrong
 * facts."), or null when the count sits in the sentence's main clause (the whole sentence must go).
 */
function withoutClause(sentence: string, re: string): string | null {
  const end = /[.!?]+["”’)]*$/.exec(sentence)?.[0] ?? "";
  let body = sentence.slice(0, sentence.length - end.length);
  const clause = new RegExp(`,\\s*(?:and\\s+|or\\s+)?[^,;:!?]*?${re}[^,;:!?]*?(?=,\\s+(?:and|or)\\s|$)`, "i");
  for (let i = 0; i < 3 && new RegExp(re, "i").test(body); i++) {
    const next = body.replace(clause, "");
    if (next === body) return null;
    body = next.replace(/\s{2,}/g, " ").trim();
  }
  const out = `${body}${end || "."}`;
  return new RegExp(re, "i").test(body) || !wellFormed(out) ? null : out;
}

/** True when cleanup broke the text: empty, a dangling "Start with:.", a lower-case start, or most of it gone. */
function broken(out: string, original: string) {
  const o = original.trim();
  return !out.trim() || (/:\s*[.!?]/.test(out) && !/:\s*[.!?]/.test(o)) || (/^[a-z]/.test(out) && !/^[a-z]/.test(o)) || (out.length < 40 && o.length >= 40);
}

/**
 * Brings the counts in a stored summary in line with the cleaned data, sentence by sentence: a count that changed is
 * rewritten ("the 11 “best of” lists" → "the 3 …"); a count now zero takes its list item or trailing clause with it, or
 * the whole sentence when it is the main clause. The template's "Start with: <fix>." is rewritten from the cleaned first
 * fix (`firstFix`) or dropped. If what's left doesn't read as a summary, `fallback` is used (else the original text with
 * only the counts replaced).
 */
export function reconcileSummary(text: string, c: Counts, opts: { firstFix?: string | null; fallback?: string } = {}) {
  const rules = countRules(c);
  if (!rules.length || !text) return text;
  const zero = rules.filter((r) => r.now === 0);
  const sentences = text.trim().split(SENTENCE_SPLIT);
  const kept: string[] = [];
  for (const s0 of sentences) {
    let s: string | null = s0;
    for (const r of zero) {
      if (s === null || !new RegExp(r.re, "i").test(s)) continue;
      s = /^start with:/i.test(s) ? (opts.firstFix ? `Start with: ${lcFirst(opts.firstFix).replace(/[.!?]+$/, "")}.` : null) : withoutClause(s, r.re);
    }
    if (s !== null) kept.push(recount(s, rules));
  }
  const out = kept.join(" ").replace(/\s{2,}/g, " ").trim();
  if (!broken(out, text)) return out;
  if (opts.fallback) return opts.fallback;
  return out && !/:\s*[.!?]/.test(out) ? out : recount(text, rules);
}

/** "Start with: <task>." for a fix title. */
export const startWithSentence = (title: string) => `Start with: ${lcFirst(title.trim()).replace(/[.!?]+$/, "")}.`;

/**
 * The summary with its "Start with…" / "Start by…" sentence rewritten to name `firstFix`, or that sentence appended
 * when there is none. Every other sentence is kept as written.
 */
export function withStartWith(text: string, firstFix: string): string {
  const sentence = startWithSentence(firstFix);
  const sentences = text.trim().split(SENTENCE_SPLIT);
  let found = false;
  const out = sentences.map((s) => {
    if (!/^(?:start|begin) (?:with|by)\b/i.test(s)) return s;
    found = true;
    return sentence;
  });
  // Two "Start with" sentences would contradict each other: keep the first.
  const kept = out.filter((s, i) => s !== sentence || out.indexOf(sentence) === i);
  return (found ? kept : [...kept, sentence]).join(" ").replace(/\s{2,}/g, " ").trim();
}

export type CleanInput<M extends StoredLike, K extends FixKitLike | null> = {
  metrics: M;
  fixes: Fix[];
  fixkit: K;
  summary: { headline: string; summary: string };
  competitors?: VendorBrand[];
  /** Rebuilds the FAQ JSON-LD after the FAQ text changed. */
  faqJsonLd?: (faq: { q: string; a: string }[]) => string;
  /**
   * Paid reports: the summary's "Start with:" sentence always names plan task #1 (added when the summary has none), so
   * it matches the report's "Start here" block and the action plan. Free checks gate their plan, so they're left alone.
   */
  startWith?: boolean;
};

type Cleaned<M extends StoredLike, K> = { metrics: M & Pick<StoredLike, "competitorPages" | "unconfirmedClaims">; fixes: Fix[]; fixkit: K; summary: { headline: string; summary: string } };

export function cleanStoredReport<M extends StoredLike, K extends FixKitLike | null>(input: CleanInput<M, K>): Cleaned<M, K> {
  const { metrics: m0 } = input;
  if (!m0 || !Array.isArray(m0.outreach) || !m0.sources) return input;
  const metrics: M & Pick<StoredLike, "competitorPages" | "unconfirmedClaims"> = { ...m0 };
  let fixes = input.fixes;
  let fixkit = input.fixkit;
  let summary = input.summary;
  const brandName = m0.site?.brandName ?? "you";
  const counts: { facts?: [number, number]; lists?: [number, number]; pages?: [number, number] } = {};

  // 1. Competitor and vendor pages out of the outreach list.
  let movedTitles: string[] = [];
  if (m0.competitorPages === undefined) {
    const brands = vendorBrands(m0, input.competitors ?? []);
    const split = splitStoredOutreach(m0.outreach, brands);
    metrics.outreach = split.outreach;
    metrics.competitorPages = competitorPages(m0.sources.topUrls ?? [], brands);
    // Only pages actually taken out of the outreach list: their pitch drafts go too (matched on the exact title below).
    movedTitles = split.moved.map((p) => p.title ?? "").filter((t) => compact(t).length >= 4);
    // The count the stored copy used: the stored fix's title ("Get onto the 11 “best of” lists"), else the old rule.
    const stored = fixes.find((f) => f.id === "listicle-gap")?.title;
    const was = stored ? (/\b(\d+) “best of”/.exec(stored)?.[1] ? Number(/\b(\d+) “best of”/.exec(stored)![1]) : 1) : m0.outreach.filter((o) => o.type === "listicle").length;
    const now = pitchableListicles(metrics.outreach).length;
    if (was !== now) counts.lists = [was, now];
    if (metrics.outreach.length !== m0.outreach.length) counts.pages = [m0.outreach.length, metrics.outreach.length];
    if (fixes.some((f) => f.id === "listicle-gap")) {
      fixes = now ? fixes.map((f) => (f.id === "listicle-gap" ? listicleFix(now, brandName) : f)) : fixes.filter((f) => f.id !== "listicle-gap");
    }
  }

  // 2. Only facts the site contradicts are "wrong"; the rest become unconfirmed claims.
  if (Array.isArray(m0.factErrors)) {
    const facts = splitStoredFacts(m0.factErrors);
    if (facts.errors.length !== m0.factErrors.length) {
      counts.facts = [m0.factErrors.length, facts.errors.length];
      const n = facts.errors.length;
      fixes = n ? fixes.map((f) => (f.id === "facts" ? factsFix(n) : f)) : fixes.filter((f) => f.id !== "facts");
    }
    metrics.factErrors = facts.errors;
    if (m0.unconfirmedClaims === undefined) metrics.unconfirmedClaims = facts.unconfirmed.slice(0, 8);
  }

  // 3. Quotes without glued domains or citation markers.
  if (m0.quotes?.aboutYou && m0.quotes?.insteadOfYou) {
    metrics.quotes = {
      ...m0.quotes,
      aboutYou: m0.quotes.aboutYou.map((q) => ({ ...q, quote: cleanQuote(q.quote) })),
      insteadOfYou: m0.quotes.insteadOfYou.map((q) => ({ ...q, quote: cleanQuote(q.quote) })),
    };
  }

  // 4. Fix kit: no pipeline wording, no pitch emails to a competitor's own page.
  if (fixkit) {
    let kit = fixkit;
    if (hasLeak(kit)) {
      const cleaned = stripLeaks(kit);
      kit = cleaned.faq && input.faqJsonLd ? { ...cleaned, faqJsonLd: input.faqJsonLd(cleaned.faq) } : cleaned;
    }
    if (movedTitles.length && kit.pitchEmails?.length) {
      kit = { ...kit, pitchEmails: kit.pitchEmails.filter((p) => !movedTitles.some((t) => pitchIsFor(p.to, t))) };
    }
    fixkit = kit;
  }

  // 5. Summary counts in line with the cleaned data, no pipeline wording.
  if (counts.facts || counts.lists || counts.pages || hasLeak(summary)) {
    // If a sentence can't be saved, fall back to the deterministic summary built from the cleaned data.
    const template = metrics.overall ? templateSummary(m0.site?.brandName ?? m0.brands.find((b) => b.isTarget)?.name ?? "your brand", metrics as Pick<Metrics, "brands" | "overall">, fixes, metrics.outreach.length) : null;
    const opts = (fallback?: string) => ({ firstFix: firstPlanFix(fixes)?.title ?? null, fallback });
    summary = stripLeaks({
      headline: reconcileSummary(summary.headline, counts, opts(template?.headline)),
      summary: reconcileSummary(summary.summary, counts, opts(template?.summary)),
    });
  }

  // 6. "Start with:" names plan task #1 (old reports said fixes[0], and model-written summaries often have none).
  const first = input.startWith ? firstPlanFix(fixes) : undefined;
  if (first && summary.summary) summary = { ...summary, summary: withStartWith(summary.summary, first.title) };
  return { metrics, fixes, fixkit, summary };
}
