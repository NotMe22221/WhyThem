/**
 * Unit economics: what one report costs us in AI/data calls, what Stripe takes, and the contribution margin of every
 * price path. Pure and client-safe (no database, no server-only imports), so it's unit-tested (tests/margin.test.ts)
 * and other code can import the price floors (MIN_REPORT_CENTS). The worked numbers are in marketing/MARGINS.md.
 *
 * Unit prices come from lib/costs.ts (PRICES, the adapters record real costs into the cost ledger with them, or with
 * the provider's own reported cost). Token counts per call are ASSUMPTIONS (marked below): no real ledger data was
 * available when this was written. Once real reports have run, compare with /admin ("Margins, last 30 days") and
 * adjust ASSUMED_* here.
 */
import type { EngineId } from "@/lib/engines/types";
import { PRESETS, TIERS, WEB_ANSWER_MAX_PROMPTS } from "@/lib/pipeline/presets";

/* ------------------------------------------------------------------------------------------------------------------
 * Unit prices (USD). Mirrors lib/costs.ts PRICES (that module is server-only); tests/margin.test.ts checks they match.
 * ---------------------------------------------------------------------------------------------------------------- */
export const UNIT_USD = {
  contextdevPerCredit: 0.002,
  dataforseoLlmLive: 0.004,
  /** SERP live task $0.002 + $0.002 for the async AI Overview (refunded when absent; assume present). */
  dataforseoAio: 0.002 + 0.002,
  perplexity: { in: 0.25e-6, out: 2.5e-6, search: 0.0025 },
  anthropicHaiku: { in: 0.1e-6, out: 0.5e-6, search: 0.01 },
  openaiMini: { in: 0.75e-6, out: 4.5e-6, search: 0.01 },
  openaiNano: { in: 0.2e-6, out: 1.25e-6 },
  geminiFlash: { in: 0.75e-6, out: 3.75e-6, grounding: 0.014 },
  serpapiPerSearch: 0.025,
} as const;

/** ASSUMED tokens / searches per call (not measured yet). */
export const ASSUMED = {
  perplexity: { in: 1500, out: 800 },
  /** Claude web search: up to 3 searches allowed (max_uses 3); search results count as input tokens. */
  claude: { in: 20_000, out: 1500, searches: 2 },
  chatgptApi: { in: 8000, out: 800, searches: 1.5 },
  geminiApi: { in: 1000, out: 1500 },
  serpapiSearches: 1.3,
  /** Extraction (gpt-5.4-nano), per batch of 5 answers. */
  extractBatch: { in: 6000, out: 1500 },
  /** Brand profile (gpt-5.4-mini) from the scraped pages. */
  profile: { in: 8000, out: 1500 },
  /** Prompt generation (gpt-5.4-mini): ~40 output tokens per question. */
  prompts: { in: 1500, outPerPrompt: 40, outBase: 200 },
  /** Summary (gpt-5.4-mini); guarded calls are retried once when they leak pipeline wording: assume 1.5 calls. */
  summary: { in: 6000, out: 1000, calls: 1.5 },
  factAudit: { in: 30_000, out: 2000, calls: 1.5, verifyUsd: 0.005 },
  fixkit: { in: 12_000, out: 6000, calls: 1.5 },
  /** Engine retries and fallbacks (transient failures are asked again up to twice). */
  contingency: 0.05,
} as const;

const tok = (p: { in: number; out: number }, t: { in: number; out: number }) => p.in * t.in + p.out * t.out;

/** Expected cost of one answer, by engine (USD). Fallback engines only run when the primary fails. */
export const ENGINE_ANSWER_USD: Record<EngineId, number> = {
  chatgpt_app: UNIT_USD.dataforseoLlmLive,
  gemini_app: UNIT_USD.dataforseoLlmLive,
  google_aio: UNIT_USD.dataforseoAio,
  perplexity_api: tok(UNIT_USD.perplexity, ASSUMED.perplexity) + UNIT_USD.perplexity.search,
  claude_api: tok(UNIT_USD.anthropicHaiku, ASSUMED.claude) + ASSUMED.claude.searches * UNIT_USD.anthropicHaiku.search,
  web_answer: 10 * UNIT_USD.contextdevPerCredit, // /web/answers fast: 10 credits (lib/contextdev.ts)
  chatgpt_api: tok(UNIT_USD.openaiMini, ASSUMED.chatgptApi) + ASSUMED.chatgptApi.searches * UNIT_USD.openaiMini.search,
  gemini_api: tok(UNIT_USD.geminiFlash, ASSUMED.geminiApi) + UNIT_USD.geminiFlash.grounding,
};

export type RunKind = "teaser" | "snapshot" | "pro";
export type CostLine = { item: string; usd: number };

/** Itemised expected cost of one run of a report kind (a re-run costs the same as its kind: it re-reads the site). */
export function estimateRun(kind: RunKind): { lines: CostLine[]; usd: number } {
  const p = PRESETS[kind];
  const lines: CostLine[] = [];
  let answers = 0;
  for (const [engine, runs] of Object.entries(p.runs) as [EngineId, number][]) {
    const n = engine === "web_answer" ? Math.min(p.promptCount, WEB_ANSWER_MAX_PROMPTS) * runs : p.promptCount * runs;
    answers += n;
    lines.push({ item: `${engine}: ${n} answers`, usd: n * ENGINE_ANSWER_USD[engine] });
  }
  if (p.llmExtraction) {
    const batches = Math.ceil(answers / 5);
    lines.push({ item: `extraction: ${batches} nano batches`, usd: batches * tok(UNIT_USD.openaiNano, ASSUMED.extractBatch) });
  }
  // Site analysis: brand 10 credits + map 1 + up to 4 key pages (6 when deep), then a profile call.
  const siteCredits = 10 + 1 + (p.deepSite ? 6 : 4);
  lines.push({ item: `site analysis: ${siteCredits} Context.dev credits + profile`, usd: siteCredits * UNIT_USD.contextdevPerCredit + tok(UNIT_USD.openaiMini, ASSUMED.profile) });
  // Competitors: company search (2 credits), plus a web search (1) when deep.
  lines.push({ item: "competitor search", usd: (2 + (p.deepSite ? 1 : 0)) * UNIT_USD.contextdevPerCredit });
  lines.push({
    item: `prompt writing: ${p.promptCount} questions`,
    usd: tok(UNIT_USD.openaiMini, { in: ASSUMED.prompts.in, out: ASSUMED.prompts.outBase + ASSUMED.prompts.outPerPrompt * p.promptCount }),
  });
  if (p.outreachScrapes) lines.push({ item: `outreach: ${p.outreachScrapes} page scrapes`, usd: p.outreachScrapes * UNIT_USD.contextdevPerCredit });
  lines.push({ item: "summary", usd: ASSUMED.summary.calls * tok(UNIT_USD.openaiMini, ASSUMED.summary) });
  if (p.factAudit) lines.push({ item: "fact audit", usd: ASSUMED.factAudit.calls * tok(UNIT_USD.openaiMini, ASSUMED.factAudit) + ASSUMED.factAudit.verifyUsd });
  if (p.fixkit) lines.push({ item: "fix kit", usd: ASSUMED.fixkit.calls * tok(UNIT_USD.openaiMini, ASSUMED.fixkit) });
  const sub = lines.reduce((s, l) => s + l.usd, 0);
  lines.push({ item: `retries/fallbacks contingency (${ASSUMED.contingency * 100}%)`, usd: sub * ASSUMED.contingency });
  return { lines, usd: sub * (1 + ASSUMED.contingency) };
}

const centsUp = (usd: number) => Math.ceil(usd * 100 - 1e-9);

/** Expected AI/data cost of one run, in cents (rounded up). `rerun` = a Pro re-run, the dearer kind. */
export const COST_ESTIMATE_CENTS = {
  teaser: centsUp(estimateRun("teaser").usd),
  snapshot: centsUp(estimateRun("snapshot").usd),
  pro: centsUp(estimateRun("pro").usd),
  rerun: centsUp(estimateRun("pro").usd),
} as const;

/** The runner's hard stop: it refuses further engine calls once a report has spent 2× its budget (lib/pipeline/runner.ts). */
export const COST_CAP_CENTS = {
  teaser: Math.round(PRESETS.teaser.budgetUsd * 200),
  snapshot: Math.round(PRESETS.snapshot.budgetUsd * 200),
  pro: Math.round(PRESETS.pro.budgetUsd * 200),
} as const;

/* ------------------------------------------------------------------------------------------------------------------
 * Fees
 * ---------------------------------------------------------------------------------------------------------------- */
export const FEES = {
  /** Standard US card pricing (lib/costs.ts PRICES.stripe). */
  cardPct: 0.029,
  cardFixedCents: 30,
  /**
   * ASSUMPTION: Stripe Managed Payments (Stripe as merchant of record; checkout sends a tax_code for it) is billed on
   * top of processing, 3.5% per transaction. Check the real number in the Stripe Dashboard; set to 0 if it's off.
   */
  managedPaymentsPct: 0.035,
} as const;

/** Stripe's estimated cut of a charge (0 for a $0 order). */
export function feeCents(amountCents: number, opts: { managedPayments?: boolean } = {}): number {
  if (amountCents <= 0) return 0;
  const pct = FEES.cardPct + (opts.managedPayments === false ? 0 : FEES.managedPaymentsPct);
  return Math.round(amountCents * pct + FEES.cardFixedCents);
}

/* ------------------------------------------------------------------------------------------------------------------
 * What a sale commits us to deliver (AI cost only; the founder's time on done-for-you is not counted here)
 * ---------------------------------------------------------------------------------------------------------------- */
export type MarginTier = "teaser" | "snapshot" | "pro" | "dfy" | "upgrade" | "rerun" | "rerun_snapshot" | "agency3" | "agency10" | "agency25";

/** Agency pack credits (lib/money.ts packCredits: n Snapshots, 2n free checks, the 25-pack also 5 Pro). */
const pack = (n: number, pro: number) => n * COST_ESTIMATE_CENTS.snapshot + pro * COST_ESTIMATE_CENTS.pro + 2 * n * COST_ESTIMATE_CENTS.teaser;

/**
 * Expected AI cost a sale commits us to, worst case on use: a Pro Report includes a free re-run (lib/rerun.ts), and we
 * assume every buyer uses it. Done-for-you and a Snapshot -> Pro upgrade deliver a Pro Report. Agency packs: every
 * credit used.
 */
export const DELIVERY_COST_CENTS: Record<MarginTier, number> = {
  teaser: COST_ESTIMATE_CENTS.teaser,
  snapshot: COST_ESTIMATE_CENTS.snapshot,
  pro: 2 * COST_ESTIMATE_CENTS.pro,
  dfy: 2 * COST_ESTIMATE_CENTS.pro,
  upgrade: 2 * COST_ESTIMATE_CENTS.pro,
  rerun: COST_ESTIMATE_CENTS.pro,
  rerun_snapshot: COST_ESTIMATE_CENTS.snapshot,
  agency3: pack(TIERS.agency3.credits, 0),
  agency10: pack(TIERS.agency10.credits, 0),
  agency25: pack(TIERS.agency25.credits, 5),
};

export type Margin = { priceCents: number; feeCents: number; costCents: number; profitCents: number; pct: number };

/** Contribution of one sale at a price (after codes): price − Stripe fees − AI cost. pct is of the price (−1 at $0). */
export function margin(priceCents: number, costCents: number, opts: { managedPayments?: boolean } = {}): Margin {
  const fee = feeCents(priceCents, opts);
  const profit = priceCents - fee - costCents;
  return { priceCents, feeCents: fee, costCents, profitCents: profit, pct: priceCents > 0 ? profit / priceCents : profit < 0 ? -1 : 0 };
}

/** Contribution margin in cents of selling `tier` at `priceCents` (what's actually charged). */
export function marginCents(priceCents: number, tier: MarginTier, opts: { managedPayments?: boolean } = {}): number {
  return margin(priceCents, DELIVERY_COST_CENTS[tier], opts).profitCents;
}

/** The margin we want on every sale. */
export const TARGET_MARGIN = 0.3;

/** Lowest price (whole dollars, rounded up) whose margin is ≥ TARGET_MARGIN for a given cost. Pure. */
export function minPriceCents(costCents: number, target = TARGET_MARGIN): number {
  const pct = FEES.cardPct + FEES.managedPaymentsPct;
  const raw = (costCents + FEES.cardFixedCents) / (1 - pct - target);
  return Math.ceil(raw / 100 - 1e-9) * 100;
}

/**
 * Planning cost per run, as a multiple of the preset budget. The budget is only the runner's warning line; it refuses
 * further engine calls at 2× (COST_CAP_CENTS). Every cost here rests on ASSUMED token counts, not ledger data, so the
 * planning cost sits halfway between the budget and the hard stop. /admin shows a red banner when the ledger's median
 * cost per report drifts above the estimate (costDrift). Revisit after the first 10 paid reports.
 */
export const PLANNING_BUDGET_MULTIPLE = 1.5;

/** Planning cost per report credit: 1.5× the preset budget per run; for Pro two runs (the report and its included re-run). */
export const PLANNING_COST_CENTS = {
  snapshot: Math.round(PRESETS.snapshot.budgetUsd * 100 * PLANNING_BUDGET_MULTIPLE),
  pro: 2 * Math.round(PRESETS.pro.budgetUsd * 100 * PLANNING_BUDGET_MULTIPLE),
} as const;

/**
 * CONTRACT (report-credit licenses import this): the lowest charge per report, after any promotion code, that keeps a
 * ≥ 30% margin at the planning cost, rounded up to whole dollars. An ESTIMATE until real ledger data exists (see above).
 * A license that sells N credits must charge at least the sum of its credits' floors after the worst code a buyer can
 * type: check a list price with minLicenseListCents / licenseMargin.
 */
export const MIN_REPORT_CENTS: Record<"snapshot" | "pro", number> = {
  snapshot: minPriceCents(PLANNING_COST_CENTS.snapshot),
  pro: minPriceCents(PLANNING_COST_CENTS.pro),
};

/* ------------------------------------------------------------------------------------------------------------------
 * Promotion codes. Stripe can't keep a code off a product: any code a buyer can type works on any order whose checkout
 * allows codes (subject to its own minimum).
 * ---------------------------------------------------------------------------------------------------------------- */
export type CodeTerms = { percentOff?: number; amountOffCents?: number; minimumCents?: number };

/**
 * The discount terms of every code in lib/promos.ts PROMOS, without the codes themselves (this module is client-safe;
 * the hidden codes must never reach a browser). tests/margin.test.ts checks this mirrors PROMOS exactly.
 */
export const CODE_TERMS: readonly CodeTerms[] = [
  { percentOff: 10 },
  { percentOff: 20 },
  { amountOffCents: 2000, minimumCents: 4000 },
  { percentOff: 30 },
  { percentOff: 25 },
];

/** What's charged for a list price with one code (none: the list price). Percent discounts rounded against us. Pure. */
export function chargeAfterCode(listCents: number, code?: CodeTerms | null): number {
  if (!code || listCents < (code.minimumCents ?? 0)) return listCents;
  if (code.percentOff) return listCents - Math.ceil((listCents * code.percentOff) / 100);
  return Math.max(0, listCents - (code.amountOffCents ?? 0));
}

/** The lowest charge any single code (or none) can bring a list price to. Pure. */
export const worstChargeCents = (listCents: number, codes: readonly CodeTerms[] = CODE_TERMS) => Math.min(listCents, ...codes.map((c) => chargeAfterCode(listCents, c)));

/** The deepest percent code a buyer can type (HUMANS30). */
export const MAX_CODE_DISCOUNT = Math.max(0, ...CODE_TERMS.map((c) => c.percentOff ?? 0)) / 100;

const wholeDollarsUp = (cents: number) => Math.ceil(cents / 100 - 1e-9) * 100;

/** The floor a bundle of credits must be charged at least, after codes: the sum of its credits' MIN_REPORT_CENTS. */
export const licenseFloorCents = (snapshot: number, pro: number) => snapshot * MIN_REPORT_CENTS.snapshot + pro * MIN_REPORT_CENTS.pro;

/**
 * Lowest whole-dollar LIST price for a bundle such that this price and every higher one still charge at least the
 * bundle's floor after the worst single code. Percent codes need floor / (1 − pct); a fixed-amount code needs
 * floor + amount, unless the bundle's floor + amount stays below that code's minimum (then the code can't take a
 * price at or above its minimum under the floor). Pure.
 */
export function minLicenseListCents(snapshot: number, pro: number, codes: readonly CodeTerms[] = CODE_TERMS): number {
  const floor = licenseFloorCents(snapshot, pro);
  if (floor <= 0) return 0;
  let need = floor;
  for (const c of codes) {
    if (c.percentOff) need = Math.max(need, floor / (1 - c.percentOff / 100));
    else if (c.amountOffCents && floor + c.amountOffCents > (c.minimumCents ?? 0)) need = Math.max(need, floor + c.amountOffCents);
  }
  return wholeDollarsUp(need);
}

/**
 * Lowest LIST price per report that is safe for a bundle of ANY size up to 100 credits of one kind, with any code. Larger
 * than MIN_REPORT_CENTS / (1 − MAX_CODE_DISCOUNT) because $20 off is deeper than 30% on small bundles.
 */
export const MIN_LIST_PER_REPORT_CENTS: Record<"snapshot" | "pro", number> = {
  snapshot: Math.max(...Array.from({ length: 100 }, (_, i) => wholeDollarsUp(minLicenseListCents(i + 1, 0) / (i + 1)))),
  pro: Math.max(...Array.from({ length: 100 }, (_, i) => wholeDollarsUp(minLicenseListCents(0, i + 1) / (i + 1)))),
};

/** Expected AI cost of credits: a Pro credit is two runs (report + included re-run), as in DELIVERY_COST_CENTS.pro. */
export const creditCostCents = (c: { snapshot: number; pro: number; teaser?: number }) =>
  c.snapshot * COST_ESTIMATE_CENTS.snapshot + c.pro * 2 * COST_ESTIMATE_CENTS.pro + (c.teaser ?? 0) * COST_ESTIMATE_CENTS.teaser;
/** The same credits at the planning cost. */
export const creditPlanningCents = (c: { snapshot: number; pro: number; teaser?: number }) =>
  c.snapshot * PLANNING_COST_CENTS.snapshot + c.pro * PLANNING_COST_CENTS.pro + (c.teaser ?? 0) * Math.round(PRESETS.teaser.budgetUsd * 100 * PLANNING_BUDGET_MULTIPLE);

/**
 * A report-credit license: one payment for `snapshot` + `pro` credits. With `code`, the margins are for that code; the
 * `withAnyCode` fields check the worst code a buyer could type at this list price.
 */
export function licenseMargin(x: { priceCents: number; snapshot: number; pro: number }, opts: { code?: CodeTerms; codes?: readonly CodeTerms[] } = {}) {
  const charged = chargeAfterCode(x.priceCents, opts.code);
  const reports = x.snapshot + x.pro;
  const floor = licenseFloorCents(x.snapshot, x.pro);
  const worst = worstChargeCents(x.priceCents, opts.codes ?? CODE_TERMS);
  return {
    chargedCents: charged,
    expected: margin(charged, creditCostCents(x)),
    planning: margin(charged, creditPlanningCents(x)),
    perReportCents: reports ? Math.floor(charged / reports) : 0,
    floorCents: floor,
    /** What's charged covers every credit's floor (a mixed license is checked against its floors' total). */
    aboveFloor: charged >= floor,
    /** The lowest charge any single code could bring this list price to, and whether that still covers the floor. */
    worstChargeCents: worst,
    aboveFloorWithAnyCode: worst >= floor,
    worstPlanning: margin(worst, creditPlanningCents(x)),
    /** The lowest list price for this bundle that is safe with any code. */
    minListCents: minLicenseListCents(x.snapshot, x.pro, opts.codes ?? CODE_TERMS),
  };
}

/* ------------------------------------------------------------------------------------------------------------------
 * Cost drift: are real reports costing more than the estimate the floors rest on?
 * ---------------------------------------------------------------------------------------------------------------- */
/** Alarm when the median real cost of a run is this much above COST_ESTIMATE_CENTS. */
export const DRIFT_ALARM = 0.3;
/** Fewer samples than this: no verdict yet. */
export const DRIFT_MIN_SAMPLES = 3;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

export type Drift = {
  kind: "snapshot" | "pro";
  n: number;
  medianCents: number | null;
  estimateCents: number;
  /** Planning cost of ONE run (the license floors assume no more than this). */
  planningRunCents: number;
  /** Median is more than DRIFT_ALARM above the estimate. */
  alarm: boolean;
  /** Median is above the planning cost of a run: the license floors no longer hold. */
  overPlanning: boolean;
};

/** Real cost per completed run (cents, from reports.cost_usd) by kind, against the estimate. Pure. */
export function costDrift(samples: readonly { kind: string; cents: number }[]): Drift[] {
  return (["snapshot", "pro"] as const).map((kind) => {
    const xs = samples.filter((s) => s.kind === kind && s.cents > 0).map((s) => s.cents);
    const estimateCents = COST_ESTIMATE_CENTS[kind];
    const planningRunCents = kind === "pro" ? PLANNING_COST_CENTS.pro / 2 : PLANNING_COST_CENTS.snapshot;
    if (xs.length < DRIFT_MIN_SAMPLES) return { kind, n: xs.length, medianCents: xs.length ? median(xs) : null, estimateCents, planningRunCents, alarm: false, overPlanning: false };
    const med = median(xs);
    return { kind, n: xs.length, medianCents: med, estimateCents, planningRunCents, alarm: med > estimateCents * (1 + DRIFT_ALARM), overPlanning: med > planningRunCents };
  });
}

/* ------------------------------------------------------------------------------------------------------------------
 * Real orders (the /admin margin panel)
 * ---------------------------------------------------------------------------------------------------------------- */
/** Credits an order sells (reports run later, not tied to the order in the ledger). */
export type Credits = { snapshot: number; pro: number; teaser?: number };

/**
 * Credit-bearing tiers whose reports run later on credits, so the ledger ties no cost to the order. Agency packs are
 * costed by DELIVERY_COST_CENTS; report-credit licenses (lib/pipeline/presets LICENSES, the licenses stream) are listed
 * here so the panel never shows a license as pure profit. A new credit tier: add it here, or put credits_snapshot /
 * credits_pro in the order's metadata (creditsOf reads both).
 */
export const CREDIT_TIERS: Record<string, Credits> = {
  lic_pro5: { snapshot: 0, pro: 5 },
  lic_pro20: { snapshot: 0, pro: 20 },
  lic_snap10: { snapshot: 10, pro: 0 },
};

const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
};

/** The credits an order sells: from its metadata (credits_snapshot / credits_pro / credits_teaser) or CREDIT_TIERS. Pure. */
export function creditsOf(tier: string, meta?: { credits_snapshot?: unknown; credits_pro?: unknown; credits_teaser?: unknown } | null): Credits | null {
  const m = { snapshot: num(meta?.credits_snapshot), pro: num(meta?.credits_pro), teaser: num(meta?.credits_teaser) };
  if (m.snapshot || m.pro || m.teaser) return m;
  return CREDIT_TIERS[tier] ?? null;
}

export type MarginOrder = {
  id: string;
  tier: string;
  status: string;
  livemode: boolean;
  amountCents: number;
  refundedCents: number;
  stripeFeeCents: number | null;
  /** AI/data cost recorded in the ledger for this order's reports (re-runs included), in cents. */
  recordedCostCents: number;
  /** Marketing costs tied to the order (referral commission), in cents. */
  marketingCents: number;
  /** Credits the order sells, when its metadata says so (credits_snapshot / credits_pro). */
  credits?: { credits_snapshot?: unknown; credits_pro?: unknown; credits_teaser?: unknown } | null;
  domain?: string | null;
  at: Date;
};

export type OrderMarginRow = MarginOrder & {
  revenueCents: number;
  feeCents: number;
  feeEstimated: boolean;
  costCents: number;
  /** True when (part of) the cost is an estimate: credits sold whose reports aren't tied to the order. */
  costEstimated: boolean;
  /** The estimated part of costCents (0 when it all comes from the ledger). */
  estimatedCostCents: number;
  profitCents: number;
  pct: number;
  /**
   * below_floor: credits sold for less than their MIN_REPORT_CENTS floor (fine at the estimate, but loses the 30% margin
   * if real costs reach the planning cost). unknown_cost: a tier with no cost model and nothing in the ledger.
   */
  flag: "below_cost" | "thin" | "below_floor" | "unknown_cost" | null;
};

const REVENUE = ["paid", "partially_refunded", "refunded", "disputed"];
/** Tiers whose reports are tied to the order (the ledger has their cost once they've run). */
const RUN_TIERS = new Set<string>(["teaser", "snapshot", "pro", "dfy", "upgrade", "rerun", "rerun_snapshot"]);

/** One order's margin, from what was really charged and what the ledger recorded. Pure. */
export function orderMargin(o: MarginOrder): OrderMarginRow {
  const revenue = Math.max(0, o.amountCents - o.refundedCents - (o.status === "disputed" ? o.amountCents - o.refundedCents : 0));
  const feeEstimated = o.stripeFeeCents == null && o.amountCents > 0;
  const fee = o.stripeFeeCents ?? feeCents(o.amountCents);
  const credits = creditsOf(o.tier, o.credits);
  const agency = o.tier in DELIVERY_COST_CENTS && o.tier.startsWith("agency");
  // Credits sold: the reports run later and aren't tied to the order, so count every credit as used.
  const estimate = agency ? DELIVERY_COST_CENTS[o.tier as MarginTier] : credits ? creditCostCents(credits) : 0;
  const cost = Math.max(o.recordedCostCents, estimate);
  const estimatedCostCents = cost - o.recordedCostCents;
  const unknown = !agency && !credits && !RUN_TIERS.has(o.tier) && o.recordedCostCents === 0 && revenue > 0;
  const profit = revenue - fee - cost - o.marketingCents;
  const pct = revenue > 0 ? profit / revenue : profit < 0 ? -1 : 0;
  const underFloor = !agency && !!credits && revenue < licenseFloorCents(credits.snapshot, credits.pro);
  const flag = profit < 0 ? "below_cost" : pct < TARGET_MARGIN && (revenue > 0 || cost > 0) ? "thin" : underFloor ? "below_floor" : unknown ? "unknown_cost" : null;
  return { ...o, revenueCents: revenue, feeCents: fee, feeEstimated, costCents: cost, costEstimated: estimatedCostCents > 0, estimatedCostCents, profitCents: profit, pct, flag };
}

/** Totals for the panel: live-mode orders where money was really taken, within the window. Pure. */
export function marginSummary(orders: MarginOrder[], since: Date) {
  const rows = orders.filter((o) => o.livemode && REVENUE.includes(o.status) && o.at >= since).map(orderMargin);
  const sum = (f: (r: OrderMarginRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  return {
    rows,
    revenueCents: sum((r) => r.revenueCents),
    feeCents: sum((r) => r.feeCents),
    feesEstimated: rows.filter((r) => r.feeEstimated).length,
    /** Ledger cost plus estimates for credits sold (see estimatedCostCents). */
    costCents: sum((r) => r.costCents),
    /** The estimated part of costCents: credits sold whose reports may not have run yet. */
    estimatedCostCents: sum((r) => r.estimatedCostCents),
    marketingCents: sum((r) => r.marketingCents),
    profitCents: sum((r) => r.profitCents),
    belowCost: rows.filter((r) => r.flag === "below_cost"),
    thin: rows.filter((r) => r.flag === "thin"),
    belowFloor: rows.filter((r) => r.flag === "below_floor"),
    unknownCost: rows.filter((r) => r.flag === "unknown_cost"),
  };
}

/**
 * "Money back": has what we kept from sales (revenue − refunds − disputes − fees − marketing) paid back everything spent
 * on AI so far (free checks included)? profitCents is the contest profit (already net of AI cost). Pure.
 */
export function moneyBack(x: { aiSpentCents: number; profitCents: number; fixedCents?: number }) {
  const keptCents = x.profitCents + x.aiSpentCents; // before AI cost
  const recouped = x.profitCents >= 0;
  return {
    aiSpentCents: x.aiSpentCents,
    keptCents,
    profitCents: x.profitCents,
    recouped,
    /** Still to earn before AI spend is paid back (0 once recouped). */
    toGoCents: recouped ? 0 : -x.profitCents,
    /** Share of AI spend paid back, 0..1 (1 when nothing was spent). */
    share: x.aiSpentCents > 0 ? Math.max(0, Math.min(1, keptCents / x.aiSpentCents)) : 1,
    /** Profit after fixed costs recorded in the ledger (not part of the contest formula). */
    afterFixedCents: x.profitCents - (x.fixedCents ?? 0),
  };
}
