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
  /** Where it's hidden or shown (for the admin page only). */
  hiddenIn: string;
  /** When the code starts being shown on the site (ISO, UTC). The Stripe code itself works from when it's created. */
  startsAt?: string;
  /** Real deadline: passed to Stripe as the promotion code's expires_at, so the code stops working then. ISO, UTC. */
  expiresAt?: string;
};

export const PROMOS: Promo[] = [
  { code: "FOUNDTHEM10", percentOff: 10, maxRedemptions: 50, hiddenIn: "the browser console on every page (DevTools → Console)" },
  { code: "LOST404", percentOff: 20, maxRedemptions: 25, hiddenIn: "the 404 page (any wrong URL, e.g. /whythem)" },
  { code: "SOURCECODE20", amountOffCents: 2000, minimumCents: 4000, maxRedemptions: 25, hiddenIn: "the HTML source of /pricing (View source, search 'psst')" },
  { code: "HUMANS30", percentOff: 30, maxRedemptions: 10, hiddenIn: "/humans.txt (the hardest one to find)" },
  {
    code: "HUNTED",
    percentOff: 25,
    maxRedemptions: 100,
    // Product Hunt launch deal: shown from launch (Tue Dec 29, 12:01am PT) until it expires (Fri Jan 1, 12am PT).
    startsAt: "2026-12-29T08:01:00Z",
    expiresAt: "2027-01-01T08:00:00Z",
    hiddenIn: "not hidden: the Product Hunt launch bar, and /pricing + checkout for visitors from Product Hunt (?ref=producthunt or utm_source=producthunt), only between startsAt and expiresAt",
  },
];

/** The Product Hunt launch deal. */
export const LAUNCH_DEAL = "HUNTED";

/** Is a dated code inside its real window at `now` (start inclusive, expiry exclusive)? Codes without dates never are. Pure. */
export function dealLive(p: Promo, now: number): boolean {
  if (!p.startsAt || !p.expiresAt) return false;
  return now >= Date.parse(p.startsAt) && now < Date.parse(p.expiresAt);
}

export const promo = (code: string) => PROMOS.find((p) => p.code === code)!;
export const promoLabel = (p: Promo) => (p.percentOff ? `${p.percentOff}% off` : `$${(p.amountOffCents ?? 0) / 100} off`);
