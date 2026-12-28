/**
 * Honest, checkable report numbers, built at view time from the stored report (pure: unit-tested, works for old reports).
 *
 * - Engine order and plain engine names for every report surface.
 * - Branded / unbranded split: questions that name the brand ("Is Acme any good?") are answered with the brand
 *   almost every time, so they inflate every headline rate. The headline leads with the questions that don't name you.
 * - The score's five components, recomputed with the same formula and weights as lib/analysis/scoring.ts.
 * - Per-answer brand lists (same deterministic matcher the pipeline scores with), so /answers filters agree with the report.
 */
import { SCORE_WEIGHTS } from "@/lib/analysis/scoring";
import { buildPatterns, findBrands, type TrackedBrand } from "@/lib/analysis/matcher";
import type { OutreachTarget } from "@/lib/analysis/recommendations";
import type { FactError } from "@/lib/pipeline/writer";
import type { StoredMetrics } from "@/lib/view";

/* ---------------------------------------------------------------- engines */

/** Report order: the engines buyers use most first; the live web answer last. */
export const ENGINE_ORDER = ["chatgpt_app", "chatgpt_api", "google_aio", "gemini_app", "gemini_api", "perplexity_api", "claude_api", "web_answer"];

export function sortEngines<T extends string>(engines: readonly T[]): T[] {
  const rank = (e: string) => {
    const i = ENGINE_ORDER.indexOf(e);
    return i === -1 ? ENGINE_ORDER.length : i;
  };
  return [...engines].sort((a, b) => rank(a) - rank(b));
}

const NAMES: Record<string, [label: string, short: string]> = {
  chatgpt_app: ["ChatGPT", "ChatGPT"],
  chatgpt_api: ["ChatGPT", "ChatGPT"],
  google_aio: ["Google AI Overviews", "AI Overviews"],
  gemini_app: ["Gemini", "Gemini"],
  gemini_api: ["Gemini", "Gemini"],
  perplexity_api: ["Perplexity", "Perplexity"],
  claude_api: ["Claude", "Claude"],
  web_answer: ["Live web answer", "Live web"],
};
/** Plain engine name. How each engine was collected (app, API, provider) is spelled out in the report's Method section. */
export const engineName = (e: string) => NAMES[e]?.[0] ?? e;
export const engineShortName = (e: string) => NAMES[e]?.[1] ?? e;

/* ---------------------------------------------------------------- new optional stored fields (WS1 contract) */

export type CompetitorPage = {
  url: string;
  title?: string;
  domain: string;
  brand: string;
  citations: number;
  engines: string[];
};
export type OutreachRow = OutreachTarget & { note?: string };
export type FactRow = FactError & { siteQuote?: string; siteUrl?: string };
export type UnconfirmedClaim = { claim: string; engine: string };
type Extras = Partial<{
  competitorPages: CompetitorPage[];
  unconfirmedClaims: UnconfirmedClaim[];
  fixkitPending: boolean;
  outreach: OutreachRow[];
  factErrors: FactRow[];
  site: StoredMetrics["site"] & { aliases?: string[] };
}>;

/** The optional fields the pipeline may store on `metrics`, read defensively (older reports have none of them). */
export function reportExtras(m: StoredMetrics) {
  const x = m as StoredMetrics & Extras;
  return {
    competitorPages: Array.isArray(x.competitorPages) ? x.competitorPages : [],
    unconfirmedClaims: Array.isArray(x.unconfirmedClaims) ? x.unconfirmedClaims : [],
    fixkitPending: x.fixkitPending === true,
    outreach: (x.outreach ?? []) as OutreachRow[],
    factErrors: (x.factErrors ?? []) as FactRow[],
    aliases: Array.isArray(x.site?.aliases) ? x.site.aliases : [],
  };
}

/* ---------------------------------------------------------------- per-answer brands */

/** The brands the report tracks, as the pipeline matched them ("target" is you). */
export function trackedBrands(m: StoredMetrics): TrackedBrand[] {
  const aliases = reportExtras(m).aliases;
  return m.brands.map((b) => ({
    key: b.key,
    name: b.isTarget ? m.site.brandName || b.name : b.name,
    domain: b.domain,
    isTarget: b.isTarget,
    ...(b.isTarget && aliases.length ? { aliases } : {}),
  }));
}

export type AnswerRow = {
  id: string;
  promptId: string;
  engine: string;
  run: number;
  ok: boolean;
  noResult: boolean;
  brands: string[];
  recs: string[];
};

/** Brand keys named in an answer, in order of first mention (the same matcher the score uses). */
export function brandsIn(text: string | null | undefined, brands: TrackedBrand[]): string[] {
  return text ? findBrands(text, brands).map((h) => h.key) : [];
}

/**
 * Brands in an answer, re-matched now, plus "you" when the pipeline found you there at the time. The target's aliases
 * (other names, spellings, product names) aren't stored on older reports, but the stored extraction's brand order was
 * matched with them, and every stored rate counts those hits. So an alias-only mention still counts here, at its stored
 * position.
 */
export function withStoredTarget(found: string[], stored: unknown): string[] {
  if (found.includes("target") || !Array.isArray(stored)) return found;
  const at = stored.indexOf("target");
  if (at === -1) return found;
  const before = new Set(stored.slice(0, at));
  let pos = 0;
  found.forEach((k, i) => {
    if (before.has(k)) pos = i + 1;
  });
  return [...found.slice(0, pos), "target", ...found.slice(pos)];
}

/** One stored answer as an index row (no text): its brands and the recommendations among them. */
export function answerRow(
  r: { id: string; promptId: string; engine: string; run: number; ok: boolean; noResult: boolean; answerText: string | null; recs: unknown; order?: unknown },
  brands: TrackedBrand[],
): AnswerRow {
  const found = counted(r) ? withStoredTarget(brandsIn(r.answerText, brands), r.order) : [];
  return {
    id: r.id,
    promptId: r.promptId,
    engine: r.engine,
    run: r.run,
    ok: r.ok,
    noResult: r.noResult,
    brands: found,
    recs: (Array.isArray(r.recs) ? (r.recs as string[]) : []).filter((k) => found.includes(k)),
  };
}

/** A counted answer: the engine answered (not an error, not "no AI Overview shown"). */
export const counted = (a: { ok: boolean; noResult: boolean }) => a.ok && !a.noResult;

/** Character ranges of brand names in `text`, for bolding (non-overlapping, in order). */
export function brandSpans(text: string, brands: TrackedBrand[]): { start: number; end: number; key: string }[] {
  const spans: { start: number; end: number; key: string }[] = [];
  for (const b of brands) {
    for (const re of buildPatterns(b)) {
      const g = new RegExp(re.source, "gi");
      for (let mm = g.exec(text); mm; mm = g.exec(text)) {
        if (mm[0].length === 0) {
          g.lastIndex++;
          continue;
        }
        spans.push({
          start: mm.index,
          end: mm.index + mm[0].length,
          key: b.key,
        });
      }
    }
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: typeof spans = [];
  for (const s of spans) if (!out.length || s.start >= out[out.length - 1].end) out.push(s);
  return out;
}

/* ---------------------------------------------------------------- branded / unbranded */

type Tally = {
  answers: number;
  mentions: Record<string, number>;
  recs: Record<string, number>;
};
export type AnswerStats = {
  branded: Record<string, Tally>;
  unbranded: Record<string, Tally>;
};

/** Count answers, mentions and recommendations per engine, split by whether the question names the brand. */
export function tallyAnswers(rows: AnswerRow[], brandedPromptIds: Set<string>): AnswerStats {
  const out: AnswerStats = { branded: {}, unbranded: {} };
  for (const a of rows) {
    if (!counted(a)) continue;
    const t = ((brandedPromptIds.has(a.promptId) ? out.branded : out.unbranded)[a.engine] ??= { answers: 0, mentions: {}, recs: {} });
    t.answers++;
    for (const k of new Set(a.brands)) t.mentions[k] = (t.mentions[k] ?? 0) + 1;
    for (const k of new Set(a.recs.filter((k) => a.brands.includes(k)))) t.recs[k] = (t.recs[k] ?? 0) + 1;
  }
  return out;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export type Headline = {
  /** Questions that don't name you. Null when every question names you (or there are none). */
  unbranded: {
    questions: number;
    answers: number;
    /** Average of the engine rates (engines weighted equally, like every rate in the report). */
    mentionRate: number;
    mentioned: number;
    recommended: number | null;
    leader: { name: string; rate: number } | null;
    won: number;
  } | null;
  branded: {
    questions: number;
    answers: number;
    mentionRate: number;
    mentioned: number;
    won: number;
  } | null;
  /** The pooled count behind the overall "Mentioned in" rate. */
  raw: { mentioned: number; answers: number; engines: number };
};

/**
 * The headline numbers. With `stats` (from the stored answers) the leader's rate and the recommendation count are exact;
 * without them the target's split still comes from the stored per-question table.
 */
export function headlineNumbers(m: StoredMetrics, stats?: AnswerStats | null): Headline {
  const engines = m.usableEngines ?? [];
  const prompts = m.prompts ?? [];
  const branded = prompts.filter((p) => p.intent === "branded");
  const unbranded = prompts.filter((p) => p.intent !== "branded");

  const fromPrompts = (ps: typeof prompts) => {
    const per = engines
      .map((e) =>
        ps.reduce(
          (acc, p) => ({
            k: acc.k + (p.perEngine[e]?.mentioned ?? 0),
            n: acc.n + (p.perEngine[e]?.total ?? 0),
          }),
          { k: 0, n: 0 },
        ),
      )
      .filter((x) => x.n > 0);
    return {
      rate: mean(per.map((x) => x.k / x.n)),
      mentioned: per.reduce((a, x) => a + x.k, 0),
      answers: per.reduce((a, x) => a + x.n, 0),
    };
  };
  const fromStats = (t: Record<string, Tally>, key: string, field: "mentions" | "recs" = "mentions") => {
    const per = engines.map((e) => t[e]).filter((x): x is Tally => !!x && x.answers > 0);
    return {
      rate: mean(per.map((x) => (x[field][key] ?? 0) / x.answers)),
      count: per.reduce((a, x) => a + (x[field][key] ?? 0), 0),
      answers: per.reduce((a, x) => a + x.answers, 0),
    };
  };

  let u: Headline["unbranded"] = null;
  if (unbranded.length) {
    const base = fromPrompts(unbranded);
    let leader: { name: string; rate: number } | null = null;
    let recommended: number | null = null;
    if (stats) {
      for (const b of m.brands.filter((b) => !b.isTarget)) {
        const r = fromStats(stats.unbranded, b.key).rate;
        if (r > 0 && (!leader || r > leader.rate)) leader = { name: b.name, rate: r };
      }
      recommended = fromStats(stats.unbranded, "target", "recs").count;
    }
    u = {
      questions: unbranded.length,
      answers: base.answers,
      mentionRate: base.rate,
      mentioned: base.mentioned,
      recommended,
      leader,
      won: unbranded.filter((p) => p.winnerIsTarget).length,
    };
  }
  let b: Headline["branded"] = null;
  if (branded.length) {
    const base = fromPrompts(branded);
    b = {
      questions: branded.length,
      answers: base.answers,
      mentionRate: base.rate,
      mentioned: base.mentioned,
      won: branded.filter((p) => p.winnerIsTarget).length,
    };
  }
  const usable = engines.map((e) => m.engines[e]).filter((e) => e && e.answers > 0);
  return {
    unbranded: u,
    branded: b,
    raw: {
      mentioned: usable.reduce((a, e) => a + Math.round(e.mentionRate * e.answers), 0),
      answers: usable.reduce((a, e) => a + e.answers, 0),
      engines: usable.length,
    },
  };
}

const pc = (x: number) => `${Math.round(x * 100)}%`;

/** "On the 45 buyer questions that don't name you, AI mentioned Acme in 3% of answers and recommended it in 0. Lovable: 68%." */
export function headlineSentence(h: Headline, brand: string): string | null {
  const u = h.unbranded;
  if (!u) return null;
  const q = `${u.questions} buyer question${u.questions === 1 ? "" : "s"}`;
  let s = `On the ${q} that don't name you, AI mentioned ${brand} in ${pc(u.mentionRate)} of answers`;
  s += u.recommended == null ? "." : ` and recommended it in ${u.recommended === 0 ? "none" : `${u.recommended} of ${u.answers}`}.`;
  if (u.leader && u.leader.rate > u.mentionRate) s += ` ${u.leader.name}: ${pc(u.leader.rate)}.`;
  return s;
}

/** "When buyers ask about you by name: mentioned in 100% of answers." */
export function brandedSentence(h: Headline): string | null {
  return h.branded ? `When buyers ask about you by name: mentioned in ${pc(h.branded.mentionRate)} of answers.` : null;
}

/* ---------------------------------------------------------------- score */

export type ScorePart = {
  key: keyof typeof SCORE_WEIGHTS;
  label: string;
  detail: string;
  points: number;
  max: number;
};

/** The score's five components, with the same formula and weights as computeMetrics (the stored score doesn't change). */
export function scoreParts(m: StoredMetrics): {
  parts: ScorePart[];
  total: number;
} {
  const o = m.overall;
  const maxSov = Math.max(0, ...m.brands.map((b) => b.sov));
  const sovNorm = maxSov > 0 ? Math.min(1, o.sov / maxSov) : 0;
  const sentNorm = o.sentiment == null ? 0.5 : (o.sentiment + 1) / 2;
  const leader = m.brands.find((b) => b.sov === maxSov);
  const tech = typeof o.tech === "number" ? o.tech : 0;
  const parts: ScorePart[] = [
    {
      key: "mention",
      label: "Mention rate",
      detail: `mentioned in ${pc(o.mentionRate)} of answers`,
      points: SCORE_WEIGHTS.mention * o.mentionRate * 100,
      max: SCORE_WEIGHTS.mention * 100,
    },
    {
      key: "sov",
      label: "Share of voice vs the leader",
      detail: leader?.isTarget ? "you lead on share of voice" : `${pc(o.sov)} vs ${leader?.name ?? "the leader"} ${pc(maxSov)}`,
      points: SCORE_WEIGHTS.sov * sovNorm * 100,
      max: SCORE_WEIGHTS.sov * 100,
    },
    {
      key: "citation",
      label: "Your site cited",
      detail: `in ${pc(o.citationRate)} of answers`,
      points: SCORE_WEIGHTS.citation * o.citationRate * 100,
      max: SCORE_WEIGHTS.citation * 100,
    },
    {
      key: "sentiment",
      label: "Tone when mentioned",
      detail:
        o.mentionRate === 0
          ? "not mentioned, so no points"
          : o.sentiment == null
            ? "no tone measured: counted as neutral"
            : `${o.sentiment >= 0.35 ? "positive" : o.sentiment < -0.15 ? "negative" : "neutral"} (${o.sentiment.toFixed(2)} on a -1 to 1 scale)`,
      points: SCORE_WEIGHTS.sentiment * (o.mentionRate > 0 ? sentNorm : 0) * 100,
      max: SCORE_WEIGHTS.sentiment * 100,
    },
    {
      key: "tech",
      label: "Technical checks",
      detail: `${pc(tech)} of the weighted checks pass`,
      points: SCORE_WEIGHTS.tech * tech * 100,
      max: SCORE_WEIGHTS.tech * 100,
    },
  ];
  return { parts, total: Math.round(parts.reduce((a, p) => a + p.points, 0)) };
}

/** One decimal, without a trailing ".0". */
export const pts = (x: number) => (Math.round(x * 10) / 10).toString();

/* ---------------------------------------------------------------- links to the raw answers */

export type AnswersFilter = {
  q?: string;
  engine?: string;
  brand?: string;
  show?: "you" | "rivals";
};

/** /r/<id>/answers link with the viewer's token kept and filters added; `base` already carries ?t= or ?s=. */
export function answersLink(base: string | undefined, f: AnswersFilter = {}): string | undefined {
  if (!base) return undefined;
  const [path, query = ""] = base.split("?");
  const p = new URLSearchParams(query);
  for (const k of ["q", "engine", "brand", "show"] as const) if (f[k]) p.set(k, f[k]!);
  return `${path}?${p.toString()}${f.q ? `#q-${f.q}` : ""}`;
}

/* ---------------------------------------------------------------- outreach ↔ drafted pitch */

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Which drafted pitch email (index in the fix kit) belongs to each outreach page, matched on the page title. */
export function pitchFor(outreach: { url: string; title?: string; domain: string }[], pitches: { to: string }[]): Map<string, number> {
  const out = new Map<string, number>();
  const used = new Set<number>();
  for (const o of outreach) {
    const t = norm(o.title ?? "");
    if (t.length < 4) continue;
    const i = pitches.findIndex((p, j) => {
      if (used.has(j)) return false;
      const to = norm(p.to);
      return to.length >= 4 && (to === t || to.includes(t) || t.includes(to));
    });
    if (i >= 0) {
      out.set(o.url, i);
      used.add(i);
    }
  }
  return out;
}

/* ---------------------------------------------------------------- Done-for-you offer */

/** Pro order statuses whose payment counts toward Done-for-you (dev_unpaid: local runs without Stripe). Same as WS4's checkout. */
export const PRO_PAID_STATUSES = ["paid", "partially_refunded", "dev_unpaid"] as const;
/** A Done-for-you order in one of these states already covers the report: never offer it twice. */
export const DFY_TAKEN_STATUSES = ["paid", "partially_refunded", "processing", "disputed", "dev_unpaid"] as const;

/**
 * Whether the report offers the Pro to Done-for-you upgrade ("offer"), says the order is under way ("taken"), or shows
 * nothing (null). The same rules as the checkout's eligibility check (lib/dfy-upgrade.ts), so "See the price" never leads
 * to a refusal: a paid, complete, non-agency, original Pro report with no Done-for-you order yet.
 */
export function dfyOfferState(
  r: { kind: string; status: string; source?: string | null; agencyId: string | null; whiteLabel: unknown; orderId: string | null },
  proOrder: { tier: string; status: string } | null,
  hasDfy: boolean,
): "offer" | "taken" | null {
  if (r.agencyId || r.whiteLabel || r.kind !== "pro" || r.status !== "complete") return null;
  if (r.source === "rerun" || r.source === "sample") return null;
  if (!r.orderId || !proOrder) return null;
  if (proOrder.tier === "dfy" || hasDfy) return (PRO_PAID_STATUSES as readonly string[]).includes(proOrder.status) || hasDfy ? "taken" : null;
  if (proOrder.tier !== "pro" && proOrder.tier !== "upgrade") return null;
  return (PRO_PAID_STATUSES as readonly string[]).includes(proOrder.status) ? "offer" : null;
}

/* ---------------------------------------------------------------- fact-check copy */

/**
 * The fact-check intro and the label for rows without a quote. Reports built before site quotes were stored have only
 * the checker's paraphrase of the site, so the "with the sentence from your site" promise is made only when every row
 * shown carries that sentence.
 */
export function factCheckCopy(rows: { siteQuote?: string }[]): { intro: string; paraphraseLabel: string; allQuoted: boolean } {
  const allQuoted = rows.every((f) => !!f.siteQuote?.trim());
  return {
    allQuoted,
    intro: allQuoted
      ? "Only claims your own site contradicts, with the sentence from your site that shows it."
      : "What AI said about you, next to what we found on your site.",
    paraphraseLabel: "What we found on your site",
  };
}

/** Live web answers are a source of answers, not an AI engine: "5 AI engines plus live web answers". */
export function engineCountLabel(engines: readonly string[], noun: "AI engines" | "engines" = "AI engines") {
  const web = engines.includes("web_answer");
  const family = (e: string) => e.replace(/_(app|api)$/, "");
  const n = new Set(engines.filter((e) => e !== "web_answer").map(family)).size;
  const one = noun === "AI engines" ? "AI engine" : "engine";
  const base = n ? `${n} ${n === 1 ? one : noun}` : "";
  if (!web) return base || `0 ${noun}`;
  return base ? `${base} plus live web answers` : "live web answers";
}
