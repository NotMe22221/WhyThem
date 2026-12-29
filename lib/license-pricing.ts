import { LICENSES, perReportCents, type LicenseId, type LicenseTier } from "@/lib/pipeline/presets";

/*
 * License prices (lib/pipeline/presets LICENSES), kept out of presets on purpose: the margin floor will come from
 * lib/margin, and lib/margin reads PRESETS/TIERS at its top level. If presets imported margin (even a re-export), any
 * module that loads presets first would evaluate margin while PRESETS is still uninitialised and throw
 * "Cannot access 'PRESETS' before initialization" (/pricing, /checkout and the Stripe webhook would 500). The chain is
 * one-way: license-pricing -> margin -> presets. tests/licenses.test.ts checks presets never imports either.
 * Pure and client-safe.
 */

/**
 * Per-report margin floor: what one report must at least bring in. lib/margin (another stream) owns the real numbers
 * (contract: export const MIN_REPORT_CENTS: Record<"snapshot" | "pro", number>); until it lands this fallback is used.
 * MERGE: replace this constant with
 *   import { MIN_REPORT_CENTS } from "@/lib/margin";
 *   export const LICENSE_MIN_REPORT_CENTS: Record<LicenseTier, number> = MIN_REPORT_CENTS;
 * here, in THIS module (never in lib/pipeline/presets).
 */
export const LICENSE_MIN_REPORT_CENTS: Record<LicenseTier, number> = { snapshot: 700, pro: 2500 };

/**
 * A license's price from its tier's live early-buyer price (whole dollars, so the per-report price is clean), never
 * below the margin floor times the number of reports. Not discountable: no codes, friend discount, price hold or
 * referral commission (so the floor holds on what WhyThem keeps).
 */
export function licensePriceCents(id: LicenseId, tierPriceCents: number, floor: Record<LicenseTier, number> = LICENSE_MIN_REPORT_CENTS) {
  const l = LICENSES[id];
  const byLadder = Math.round(tierPriceCents) * l.priceMultiple;
  const minimum = floor[l.tier] * l.reports;
  return Math.ceil(Math.max(byLadder, minimum) / 100) * 100;
}

/** A license's price and per-report price from the live ladder prices. */
export function licenseQuote(id: LicenseId, prices: { snapshot: number; pro: number }, floor?: Record<LicenseTier, number>) {
  const l = LICENSES[id];
  const priceCents = licensePriceCents(id, prices[l.tier], floor);
  const singleCents = prices[l.tier];
  return { ...l, priceCents, perReportCents: perReportCents(id, priceCents), singleCents, savingCents: Math.max(0, singleCents * l.reports - priceCents) };
}
