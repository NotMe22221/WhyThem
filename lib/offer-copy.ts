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
  /**
   * What we can honestly say about checking our numbers today. Restore "Every number links to the raw AI answers
   * behind it" only once the report links each number to its answers (plan WS2 task 1).
   */
  proof: "Every raw AI answer behind the numbers is included, so you can check our maths.",
} as const;
