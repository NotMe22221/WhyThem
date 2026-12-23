/** One wording for the refund promise everywhere (client-safe: no env access). */
export const GUARANTEE = {
  short: "7-day money-back guarantee",
  long: "Not happy with your report? Email us within 7 days of purchase for a full refund, no questions asked.",
  /** Agency packs and done-for-you have their own terms (see /legal/refunds); never promise them the general guarantee. */
  agency: "Unused credits are refundable within 14 days of purchase.",
  dfy: "Done-for-you: full refund if we don't deliver everything within 7 days of purchase.",
};
