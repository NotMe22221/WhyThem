/**
 * One honest description of each offer, used everywhere we sell it (pricing cards, checkout, /t, home, /pricing).
 * Client-safe (no env, no database). tests/offers.test.ts checks these lines against the pipeline presets, so the
 * copy can't drift from what a report really runs.
 */

/** Engines in the order buyers know them. Plain text: no logos. */
export const REPORT_ENGINES = "ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews";

export const OFFER = {
  free: "5 buyer questions on ChatGPT and Perplexity",
  snapshot: `30 questions on ${REPORT_ENGINES} (ChatGPT and Gemini asked 2×)`,
  pro: `50 questions on ${REPORT_ENGINES} (ChatGPT, Gemini and Perplexity asked 3×), plus live web answers on your top 10`,
  /** Short forms for tight spots (tier pickers, the free-result footnote). */
  snapshotShort: "30 questions on 5 AI engines",
  proShort: "50 questions on 5 AI engines, plus live web answers",
} as const;

/**
 * The fix prompts (lib/fix-prompt): every fix in a paid report has a "Copy as AI-agent prompt" button, and the fix plan
 * downloads as one .md file (/api/report/<id>/fixes). Snapshot gets them too; this line is sold on the Pro list only.
 */
export const FIX_PROMPTS = "Every fix as a copy-paste prompt for Claude, ChatGPT or Cursor, plus a .md download";

/**
 * What we say about checking our numbers. True since the report links each number to a filtered view of its answers
 * (/r/<id>/answers?q=…&engine=…; checked in the live /sample HTML on Dec 24 2026). Kept apart from OFFER: tests/offers.test.ts
 * still guards OFFER against this claim from before those links existed (plan WS5 task 4 restores it; the merge flips
 * that guard into a check that the report links its numbers). If the links ever go, go back to "Every raw AI answer
 * behind the numbers is included".
 */
export const PROOF = {
  short: "Every number links to the raw AI answers behind it",
  long: "Every number links to the raw AI answers behind it, so you can check our maths.",
} as const;

/**
 * Report-credit licenses (lib/licenses, lib/pipeline/presets LICENSES): the same lines on /pricing, checkout, the
 * license page, Stripe and /legal/terms. Every claim here is enforced in code: keys don't expire, any website works,
 * no code/friend discount/hold applies, and each license moves the early-buyer ladder by its number of reports.
 */
/**
 * Confirmed by the founder (Dec 29, 2026): the license refund window (the same 14 days as agency-pack credits,
 * lib/guarantee GUARANTEE.agency) and the notice promised if WhyThem stops operating. Every page, the Stripe
 * submit text and the key email read these two numbers from here.
 */
export const LICENSE_REFUND_DAYS = 14;
export const LICENSE_SHUTDOWN_NOTICE_DAYS = 30;

export const LICENSE_COPY = {
  headline: "Licenses: pay once, run reports any time",
  promise: "Reports never expire. Use them on any website, and share the key with your team or a client.",
  rules: "Not discountable; counts toward early-buyer pricing.",
  /** Honest urgency: the price follows the live early-buyer ladder, and buying locks it in for every report. */
  lockIn: "Lock in today's early-buyer price for every report on the license.",
  guarantee: `Unused reports on a license are refundable within ${LICENSE_REFUND_DAYS} days of purchase.`,
} as const;

/** sessionStorage key that carries a license key from /license to checkout (never in a URL). */
export const LICENSE_SESSION_KEY = "wt_license_key";
