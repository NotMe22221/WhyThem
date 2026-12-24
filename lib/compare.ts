/**
 * Honest before/after for a re-run. Pure, so it's unit-tested.
 *
 * Only like-for-like data is compared: the questions whose text appears in both runs, on the engines that answered in
 * both. Every change is tested for chance: AI answers vary from run to run, so a move only counts as a "clear change"
 * when a two-proportion z-test says it's unlikely to be noise (|z| ≥ 1.96, about 95% confidence), or when the two
 * runs' Wilson 95% ranges don't overlap. Everything else is "within normal variation".
 */
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";
import { wilson } from "@/lib/analysis/scoring";

type PerEngine = Record<string, { mentioned: number; total: number; noResult?: number }>;
/** The slice of a stored report this needs (works for old reports too: every field it reads has always been stored). */
export type RunLike = {
  metrics: {
    prompts?: { id?: string; text: string; intent?: string; perEngine?: PerEngine }[];
    engines?: Record<string, { answers?: number; citationRate?: number } | undefined>;
  };
};

export type Count = { k: number; n: number };
export type Change = {
  before: Count;
  now: Count;
  /** Change in percentage points, from the rounded percentages ("42% → 40%" is always -2). */
  points: number;
  /** Unlikely to be run-to-run noise. */
  clear: boolean;
};
export type QuestionChange = Change & { text: string };

export type Comparison = {
  /** Questions asked in both runs (matched by text). */
  questions: number;
  /** Engines with answers in both runs, in display order. */
  engines: string[];
  /** Your mentions across the matched questions and engines. */
  overall: Change;
  perEngine: Record<string, Change>;
  /** Questions where you're now mentioned in more / fewer answers: clear changes first, then the biggest moves. */
  more: QuestionChange[];
  less: QuestionChange[];
  /** Answers that cite your own site, on the shared engines. Null when neither run has that data. */
  ownCitations: Change | null;
  /** One line for the top of the section and the re-run email: "Overall: no clear change yet. Clear gains on …". */
  verdict: string;
  /** Short form for an email subject: "clear gains on Perplexity" / "no clear change yet". */
  headline: string;
};

const Z = 1.96;
export const normQuestion = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[?.!\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

const rate = (c: Count) => (c.n ? c.k / c.n : 0);
const pctRound = (c: Count) => Math.round(rate(c) * 100);

/** Two-proportion z statistic (pooled). 0 when either side has no answers or nothing varies. */
export function zScore(a: Count, b: Count): number {
  if (!a.n || !b.n) return 0;
  const p = (a.k + b.k) / (a.n + b.n);
  const se = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
  return se ? (rate(b) - rate(a)) / se : 0;
}

/** Is the move from `before` to `now` bigger than run-to-run noise? */
export function isClearChange(before: Count, now: Count): boolean {
  if (!before.n || !now.n || before.k * now.n === now.k * before.n) return false;
  if (Math.abs(zScore(before, now)) >= Z) return true;
  const [lo1, hi1] = wilson(before.k, before.n);
  const [lo2, hi2] = wilson(now.k, now.n);
  return hi1 < lo2 || hi2 < lo1;
}

export function change(before: Count, now: Count): Change {
  return { before, now, points: pctRound(now) - pctRound(before), clear: isClearChange(before, now) };
}

const add = (a: Count, b: Count): Count => ({ k: a.k + b.k, n: a.n + b.n });
const ZERO: Count = { k: 0, n: 0 };

/** Display order used across the report. Unknown engines go last, alphabetically. */
const ORDER = ["chatgpt_app", "chatgpt_api", "google_aio", "gemini_app", "gemini_api", "perplexity_api", "claude_api", "web_answer"];
const byOrder = (a: string, b: string) => {
  const x = ORDER.indexOf(a);
  const y = ORDER.indexOf(b);
  return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b);
};

export const engineName = (e: string) => ENGINE_LABELS[e as EngineId]?.short ?? e;

const list = (xs: string[]) => (xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export function compareRuns(before: RunLike, now: RunLike, label: (engine: string) => string = engineName): Comparison {
  const prev = new Map<string, PerEngine>();
  for (const p of before.metrics.prompts ?? []) prev.set(normQuestion(p.text), p.perEngine ?? {});
  const matched = (now.metrics.prompts ?? [])
    .map((p) => ({ text: p.text, now: p.perEngine ?? {}, before: prev.get(normQuestion(p.text)) }))
    .filter((x): x is { text: string; now: PerEngine; before: PerEngine } => !!x.before);

  // Engines that answered at least one matched question in both runs.
  const engineSet = new Set<string>();
  for (const q of matched) for (const e of Object.keys(q.now)) if ((q.now[e]?.total ?? 0) > 0 && (q.before[e]?.total ?? 0) > 0) engineSet.add(e);
  // A question/engine pair only counts if both runs have answers for it, so a gap in one run can't look like a change.
  const engines = [...engineSet].filter((e) => matched.some((q) => (q.now[e]?.total ?? 0) > 0 && (q.before[e]?.total ?? 0) > 0)).sort(byOrder);

  const perEngineCounts: Record<string, { before: Count; now: Count }> = {};
  for (const e of engines) perEngineCounts[e] = { before: ZERO, now: ZERO };
  let totBefore = ZERO;
  let totNow = ZERO;
  const questionRows: QuestionChange[] = [];
  const counted = new Set<string>();
  for (const q of matched) {
    let qb = ZERO;
    let qn = ZERO;
    for (const e of engines) {
      const b = q.before[e];
      const n = q.now[e];
      if (!b?.total || !n?.total) continue;
      const cb = { k: b.mentioned, n: b.total };
      const cn = { k: n.mentioned, n: n.total };
      qb = add(qb, cb);
      qn = add(qn, cn);
      perEngineCounts[e] = { before: add(perEngineCounts[e].before, cb), now: add(perEngineCounts[e].now, cn) };
    }
    if (!qb.n || !qn.n) continue;
    counted.add(normQuestion(q.text));
    totBefore = add(totBefore, qb);
    totNow = add(totNow, qn);
    questionRows.push({ text: q.text, ...change(qb, qn) });
  }

  const perEngine = Object.fromEntries(engines.map((e) => [e, change(perEngineCounts[e].before, perEngineCounts[e].now)]));
  const overall = change(totBefore, totNow);
  const byMove = (a: QuestionChange, b: QuestionChange) => Number(b.clear) - Number(a.clear) || Math.abs(b.points) - Math.abs(a.points);
  const more = questionRows.filter((q) => q.points > 0).sort(byMove);
  const less = questionRows.filter((q) => q.points < 0).sort(byMove);

  // Own-site citations: stored per engine as a rate over that engine's answers, so rebuild the counts.
  let cb = ZERO;
  let cn = ZERO;
  for (const e of engines) {
    const b = before.metrics.engines?.[e];
    const n = now.metrics.engines?.[e];
    if (!b?.answers || !n?.answers || b.citationRate == null || n.citationRate == null) continue;
    cb = add(cb, { k: Math.round(b.citationRate * b.answers), n: b.answers });
    cn = add(cn, { k: Math.round(n.citationRate * n.answers), n: n.answers });
  }
  const ownCitations = cb.n && cn.n ? change(cb, cn) : null;

  const gains = engines.filter((e) => perEngine[e].clear && perEngine[e].points > 0);
  const drops = engines.filter((e) => perEngine[e].clear && perEngine[e].points < 0);
  const fmt = (es: string[]) => list(es.map((e) => `${label(e)} (${signed(perEngine[e].points)})`));
  const has = overall.before.n > 0 && overall.now.n > 0;
  const lead = !has
    ? "Overall: nothing to compare yet."
    : overall.clear
      ? `Overall: ${overall.points > 0 ? "a clear gain" : "a clear drop"} (${pctRound(overall.before)}% → ${pctRound(overall.now)}% of answers mention you).`
      : "Overall: no clear change yet.";
  const parts = [lead];
  if (gains.length) parts.push(`Clear gains on ${fmt(gains)}.`);
  if (drops.length) parts.push(`Clear drops on ${fmt(drops)}.`);
  if (has && !gains.length && !drops.length && !overall.clear) parts.push("Every engine moved within normal run-to-run variation.");

  // The subject line leads with the overall direction whenever it disagrees with (or isn't settled by) the engines
  // named, so a clear overall drop never reads as good news (and the other way round).
  const overallText = overall.clear ? (overall.points > 0 ? "a clear gain overall" : "a clear drop overall") : "no clear change overall";
  const up = overall.clear && overall.points > 0;
  const down = overall.clear && overall.points < 0;
  const gainsText = list(gains.map(label));
  const dropsText = list(drops.map(label));
  const headline = !has
    ? "nothing to compare yet"
    : gains.length && !drops.length
      ? up
        ? `clear gains on ${gainsText}`
        : down
          ? `a clear drop overall, with gains on ${gainsText}`
          : `no clear change overall; gains on ${gainsText}`
      : drops.length && !gains.length
        ? down
          ? `clear drops on ${dropsText}`
          : up
            ? `a clear gain overall, with drops on ${dropsText}`
            : `no clear change overall; drops on ${dropsText}`
        : gains.length && drops.length
          ? `${overallText}; gains on ${gainsText}, drops on ${dropsText}`
          : overall.clear
            ? overallText
            : "no clear change yet";

  return { questions: counted.size, engines, overall, perEngine, more, less, ownCitations, verdict: parts.join(" "), headline };
}

/** "Compared on the 28 questions and 6 engines both runs answered." */
export function scopeLine(c: Pick<Comparison, "questions" | "engines">) {
  const q = `${c.questions} question${c.questions === 1 ? "" : "s"}`;
  const e = `${c.engines.length} engine${c.engines.length === 1 ? "" : "s"}`;
  return `Compared on the ${q} and ${e} both runs answered.`;
}

/* ---------------------------------------------------------------- wording shared by the web report and the PDF */

type RunMeta = { kind: string; completedAt: Date | string | null; createdAt: Date | string };

export type ChangesCopy = {
  /** "snapshot": a Pro Report bought as an upgrade, compared with its Snapshot (no re-run wording anywhere). */
  variant: "rerun" | "snapshot";
  eyebrow: string;
  title: string;
  /** What was compared, and why the two runs' rates can be compared. */
  scope: string;
  /** A line an owner can paste into Slack or LinkedIn. */
  share: (brand: string, shareUrl: string) => string;
};

const shortDate = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/**
 * Heading and scope copy for a before/after (sprint contract 4): a Pro Report whose previous run is a Snapshot is a
 * "since your Snapshot" comparison; anything else is a re-run.
 */
export function changesCopy(before: RunMeta, now: Pick<RunMeta, "kind">, c: Pick<Comparison, "questions" | "engines" | "verdict">): ChangesCopy {
  const date = shortDate(before.completedAt ?? before.createdAt);
  if (before.kind === "snapshot" && now.kind === "pro") {
    const q = `${c.questions} question${c.questions === 1 ? "" : "s"}`;
    const e = `${c.engines.length} engine${c.engines.length === 1 ? "" : "s"}`;
    return {
      variant: "snapshot",
      eyebrow: "Since your Snapshot",
      title: `What changed since your ${date} Snapshot`,
      scope: `Compared on the ${q} both reports asked, on the ${e} both ran. The Pro Report asks ChatGPT, Gemini and Perplexity 3 times, so its rates are steadier.`,
      share: (brand, url) => `We checked our AI visibility again for ${brand}, ${c.questions} questions on ${e}: ${c.verdict} ${url}#changes`,
    };
  }
  return {
    variant: "rerun",
    eyebrow: "Re-run",
    title: `What changed since ${date}`,
    scope: scopeLine(c),
    share: (brand, url) => `We re-ran our AI visibility check for ${brand}: ${c.verdict} ${url}#changes`,
  };
}
