/**
 * Hidden discount codes ("easter eggs"). Each one is hidden somewhere on the site; the admin page
 * /admin/promos creates them in Stripe. Caps (max redemptions, minimum order) keep a leaked code from eating profit.
 */
export type Promo = {
  code: string;
  /** Percent off, or a fixed amount off in cents. */
  percentOff?: number;
  amountOffCents?: number;
  maxRedemptions: number;
  /** Smallest order the code works on, in cents. */
  minimumCents?: number;
  /** Where it's hidden (for the admin page only). */
  hiddenIn: string;
};

export const PROMOS: Promo[] = [
  { code: "FOUNDTHEM10", percentOff: 10, maxRedemptions: 50, hiddenIn: "the browser console on every page (DevTools → Console)" },
  { code: "LOST404", percentOff: 20, maxRedemptions: 25, hiddenIn: "the 404 page (any wrong URL, e.g. /whythem)" },
  { code: "SOURCECODE20", amountOffCents: 2000, minimumCents: 4000, maxRedemptions: 25, hiddenIn: "the HTML source of /pricing (View source, search 'psst')" },
  { code: "HUMANS30", percentOff: 30, maxRedemptions: 10, hiddenIn: "/humans.txt (the hardest one to find)" },
];

export const promo = (code: string) => PROMOS.find((p) => p.code === code)!;
export const promoLabel = (p: Promo) => (p.percentOff ? `${p.percentOff}% off` : `$${(p.amountOffCents ?? 0) / 100} off`);
