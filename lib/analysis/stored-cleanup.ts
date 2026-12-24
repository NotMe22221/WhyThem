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

type FactErrorLike = { claim: string; truth: string; engine: string; sourceUrl: string | null; siteQuote?: string; siteUrl?: string };
type QuoteSetLike = { aboutYou: { quote: string }[]; insteadOfYou: { quote: string }[] };
type FixKitLike = { faq?: { q: string; a: string }[]; pitchEmails?: { to: string; subject: string; body: string }[]; faqJsonLd?: string };

export type StoredLike = Pick<Metrics, "brands" | "sources"> & {
  outreach: OutreachTarget[];
  factErrors: FactErrorLike[];
  quotes?: QuoteSetLike;
  site?: { brandName?: string };
  competitorPages?: CompetitorPage[];
  unconfirmedClaims?: { claim: string; engine: string }[];
};

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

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

/** Removes one clause and tidies the punctuation it leaves behind. */
function dropClause(text: string, clause: RegExp) {
  return text
    .replace(clause, "")
    .replace(/(^|[.!?]\s+)[.,;]\s*/g, "$1")
    .replace(/\s+([.,;])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Brings counts in a stored summary in line with the cleaned data: "the 11 “best of” lists" → the new count, and a
 * clause about wrong facts is rewritten (new count) or removed (none left).
 */
export function reconcileSummary(text: string, c: { facts?: [number, number]; lists?: [number, number]; pages?: [number, number] }) {
  let out = text;
  if (c.pages && c.pages[0] !== c.pages[1]) {
    const [was, now] = c.pages;
    // The template's "We found 20 frequently cited pages that mention competitors but not you."
    out = out.replace(new RegExp(`\\b${numRe(was)} (frequently cited|outreach) (pages?|targets?)( that mentions?)?`, "gi"), (_m, adj: string, noun: string, that?: string) => {
      const one = now === 1;
      const n = noun.replace(/s$/, "") + (one ? "" : "s");
      return `${now} ${adj} ${n}${that ? (one ? " that mentions" : " that mention") : ""}`;
    });
  }
  if (c.facts && c.facts[0] !== c.facts[1]) {
    const [was, now] = c.facts;
    if (now > 0) {
      out = out.replace(new RegExp(`\\b${numRe(was)} (wrong|incorrect) facts?\\b`, "gi"), (_m, adj: string) => `${now} ${adj} fact${now === 1 ? "" : "s"}`);
    } else {
      const clause = new RegExp(`,?\\s*(?:and\\s+)?[^,.;:]*\\b${numRe(was)} (?:wrong|incorrect) facts?\\b[^,.;]*`, "i");
      for (let i = 0; i < 5 && clause.test(out); i++) out = dropClause(out, clause);
    }
  }
  if (c.lists && c.lists[0] !== c.lists[1]) {
    const [was, now] = c.lists;
    if (now > 0) {
      out = out.replace(new RegExp(`\\b${numRe(was)} (["“]best of["”]) lists?`, "gi"), (_m, q: string) => `${now} ${q} list${now === 1 ? "" : "s"}`);
    } else {
      const clause = new RegExp(`,?\\s*(?:and\\s+)?[^,.;:]*\\b${numRe(was)} ["“]best of["”] lists?[^,.;]*`, "i");
      for (let i = 0; i < 5 && clause.test(out); i++) out = dropClause(out, clause);
    }
  }
  return out;
}

export type CleanInput<M extends StoredLike, K extends FixKitLike | null> = {
  metrics: M;
  fixes: Fix[];
  fixkit: K;
  summary: { headline: string; summary: string };
  competitors?: VendorBrand[];
  /** Rebuilds the FAQ JSON-LD after the FAQ text changed. */
  faqJsonLd?: (faq: { q: string; a: string }[]) => string;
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
    movedTitles = [...split.moved, ...metrics.competitorPages].map((p) => p.title ?? "").filter((t) => compact(t).length >= 4);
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
      const titles = movedTitles.map(compact);
      kit = { ...kit, pitchEmails: kit.pitchEmails.filter((p) => !titles.some((t) => compact(p.to).includes(t))) };
    }
    fixkit = kit;
  }

  // 5. Summary counts in line with the cleaned data, no pipeline wording.
  if (counts.facts || counts.lists || counts.pages || hasLeak(summary)) {
    summary = stripLeaks({ headline: reconcileSummary(summary.headline, counts), summary: reconcileSummary(summary.summary, counts) });
  }
  return { metrics, fixes, fixkit, summary };
}
