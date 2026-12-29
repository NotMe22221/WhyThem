import type { EngineId } from "@/lib/engines/types";

export type ReportKind = "teaser" | "snapshot" | "pro" | "leaderboard";

export type Preset = {
  promptCount: number;
  runs: Partial<Record<EngineId, number>>;
  competitorLimit: number;
  deepSite: boolean;
  outreachScrapes: number;
  factAudit: boolean;
  fixkit: boolean;
  llmExtraction: boolean;
  budgetUsd: number;
};

export const PRESETS: Record<ReportKind, Preset> = {
  teaser: {
    promptCount: 5,
    runs: { chatgpt_app: 1, perplexity_api: 1 },
    competitorLimit: 6,
    deepSite: false,
    outreachScrapes: 0,
    factAudit: false,
    fixkit: false,
    llmExtraction: false,
    budgetUsd: 0.3,
  },
  snapshot: {
    promptCount: 30,
    runs: { chatgpt_app: 2, gemini_app: 2, perplexity_api: 1, claude_api: 1, google_aio: 1 },
    competitorLimit: 8,
    deepSite: true,
    outreachScrapes: 5,
    factAudit: false,
    fixkit: false,
    llmExtraction: true,
    budgetUsd: 2.5,
  },
  pro: {
    promptCount: 50,
    runs: { chatgpt_app: 3, gemini_app: 3, perplexity_api: 3, claude_api: 1, google_aio: 1, web_answer: 1 },
    competitorLimit: 10,
    deepSite: true,
    outreachScrapes: 12,
    factAudit: true,
    fixkit: true,
    llmExtraction: true,
    budgetUsd: 6,
  },
  leaderboard: {
    promptCount: 20,
    runs: { chatgpt_app: 3, gemini_app: 3, perplexity_api: 3, claude_api: 1, google_aio: 1 },
    competitorLimit: 20,
    deepSite: false,
    outreachScrapes: 0,
    factAudit: false,
    fixkit: false,
    llmExtraction: true,
    budgetUsd: 5,
  },
};

/** Context.dev web answers run only on the first N recommendation prompts (cost cap). */
export const WEB_ANSWER_MAX_PROMPTS = 10;

export const TIERS = {
  snapshot: { name: "Snapshot", priceCents: 4900, kind: "snapshot" as const },
  pro: { name: "Pro Report", priceCents: 14900, kind: "pro" as const },
  agency3: { name: "Agency starter (3 reports)", priceCents: 12900, credits: 3 },
  agency10: { name: "Agency 10-pack", priceCents: 39900, credits: 10 },
  agency25: { name: "Agency 25-pack", priceCents: 99900, credits: 25 },
  rerun: { name: "Re-run (day 7–60)", priceCents: 3900 },
  /** Done-for-you: the Pro Report plus hands-on implementation, delivered within 7 days. */
  dfy: { name: "Done-for-you", priceCents: 49000, kind: "pro" as const },
} as const;
export type TierId = keyof typeof TIERS;

/* ------------------------------------------------------------------------------------------------------------------
 * Report-credit licenses: pay once for N reports of one tier, at a multiple of that tier's live early-buyer price, and
 * redeem them any time, on any website, with a key (lib/licenses). Pure and client-safe.
 * ---------------------------------------------------------------------------------------------------------------- */

export type LicenseId = "lic_pro5" | "lic_pro20" | "lic_snap10";
export type LicenseTier = "snapshot" | "pro";
export type LicenseProduct = {
  id: LicenseId;
  tier: LicenseTier;
  /** Reports on the license. */
  reports: number;
  /** Price = this many times the tier's live price (a 5-report Pro license costs 4 Pro Reports: one is free). */
  priceMultiple: number;
  /** Stripe product name. */
  name: string;
  /** Short label for pickers and the pricing page. */
  label: string;
};

export const LICENSES: Record<LicenseId, LicenseProduct> = {
  lic_pro5: { id: "lic_pro5", tier: "pro", reports: 5, priceMultiple: 4, name: "WhyThem Pro license · 5 reports", label: "Pro license · 5 reports" },
  lic_pro20: { id: "lic_pro20", tier: "pro", reports: 20, priceMultiple: 15, name: "WhyThem Pro license · 20 reports", label: "Pro license · 20 reports" },
  lic_snap10: { id: "lic_snap10", tier: "snapshot", reports: 10, priceMultiple: 8, name: "WhyThem Snapshot license · 10 reports", label: "Snapshot license · 10 reports" },
};
/** Display order: the 5-report Pro license first (the one most buyers want). */
export const LICENSE_IDS: LicenseId[] = ["lic_pro5", "lic_pro20", "lic_snap10"];
export const isLicenseId = (t: unknown): t is LicenseId => typeof t === "string" && t in LICENSES;

/**
 * Per-report margin floor: what one report must at least bring in after costs. lib/margin (another stream) owns the
 * real numbers (contract: export const MIN_REPORT_CENTS: Record<"snapshot" | "pro", number>); until it lands this
 * fallback is used. MERGE: replace this constant with `export { MIN_REPORT_CENTS } from "@/lib/margin"`.
 */
export const LICENSE_MIN_REPORT_CENTS: Record<LicenseTier, number> = { snapshot: 700, pro: 2500 };

/**
 * A license's price from its tier's live early-buyer price (whole dollars, so the per-report price is clean), never
 * below the margin floor times the number of reports. Not discountable: no codes, friend discount or price hold.
 */
export function licensePriceCents(id: LicenseId, tierPriceCents: number, floor: Record<LicenseTier, number> = LICENSE_MIN_REPORT_CENTS) {
  const l = LICENSES[id];
  const byLadder = Math.round(tierPriceCents) * l.priceMultiple;
  const minimum = floor[l.tier] * l.reports;
  return Math.ceil(Math.max(byLadder, minimum) / 100) * 100;
}

/** What each report on the license costs (rounded down to the cent: never claims a lower price than the real one). */
export const perReportCents = (id: LicenseId, priceCents: number) => Math.floor(priceCents / LICENSES[id].reports);

/** A license's price and per-report price from the live ladder prices. */
export function licenseQuote(id: LicenseId, prices: { snapshot: number; pro: number }, floor?: Record<LicenseTier, number>) {
  const l = LICENSES[id];
  const priceCents = licensePriceCents(id, prices[l.tier], floor);
  const singleCents = prices[l.tier];
  return { ...l, priceCents, perReportCents: perReportCents(id, priceCents), singleCents, savingCents: Math.max(0, singleCents * l.reports - priceCents) };
}

/**
 * How many early-buyer slots an order takes, and on which product's ladder: one per report sold. A license moves its
 * tier's ladder by its number of reports; upgrades count as a Pro Report. Anything else (agency packs, re-runs, license
 * redemptions) moves no ladder. Pure.
 */
export function ladderUnits(tier: string): { tier: "snapshot" | "pro" | "dfy"; n: number } | null {
  if (tier === "snapshot" || tier === "pro" || tier === "dfy") return { tier, n: 1 };
  if (tier === "upgrade") return { tier: "pro", n: 1 };
  if (isLicenseId(tier)) return { tier: LICENSES[tier].tier, n: LICENSES[tier].reports };
  return null;
}

/** Progress line while the engines run: questions, engines and answers are three different numbers. */
export function runningMessage(questions: number, engines: number, answers: number) {
  return `Asking ${questions} question${questions === 1 ? "" : "s"} on ${engines} engine${engines === 1 ? "" : "s"} (${answers} answer${answers === 1 ? "" : "s"} in total)…`;
}

/**
 * When a Pro fix kit that failed at completion is retried (from the stored report data): 3 retries, about 20 minutes,
 * 2 hours and 6 hours after the report completed. After the last one fails, a human is alerted.
 */
export const FIXKIT_RETRY_AFTER_MIN = [20, 120, 360] as const;
export const FIXKIT_MAX_RETRIES = FIXKIT_RETRY_AFTER_MIN.length;

export function fixkitRetryDue(retriesDone: number, completedAt: Date | null, now: Date) {
  if (retriesDone >= FIXKIT_MAX_RETRIES) return false;
  if (!completedAt) return true;
  return now.getTime() - completedAt.getTime() >= FIXKIT_RETRY_AFTER_MIN[retriesDone] * 60_000;
}
