import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { stripe } from "@/lib/stripe";

/**
 * Hidden discount codes ("easter eggs"). Each one is hidden somewhere on the site; the admin page
 * /admin/promos creates them in Stripe. Caps (max redemptions, minimum order) keep a leaked code from eating profit.
 *
 * Server-only: the list (every code and where it's hidden) must never reach client JavaScript, or the hidden-code game
 * is over and a dated code could be read before its start. Each page renders only its own code, on the server
 * (tests/promo-bundle.test.ts checks the built client chunks).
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
  /**
   * When the code starts working and being shown (ISO, UTC). A dated code is created in Stripe switched off, and the
   * hourly /api/cron/promos switches it on at this moment (activatePromos), so nobody can use it early.
   */
  startsAt?: string;
  /** Real deadline: passed to Stripe as the promotion code's expires_at, so the code stops working then. ISO, UTC. */
  expiresAt?: string;
};

/** The Product Hunt launch deal. */
export const LAUNCH_DEAL = "HUNTED";

export const PROMOS: Promo[] = [
  { code: "FOUNDTHEM10", percentOff: 10, maxRedemptions: 50, hiddenIn: "the browser console on every page (DevTools → Console)" },
  { code: "LOST404", percentOff: 20, maxRedemptions: 25, hiddenIn: "the 404 page (any wrong URL, e.g. /whythem)" },
  { code: "SOURCECODE20", amountOffCents: 2000, minimumCents: 4000, maxRedemptions: 25, hiddenIn: "the HTML source of /pricing (View source, search 'psst')" },
  { code: "HUMANS30", percentOff: 30, maxRedemptions: 10, hiddenIn: "/humans.txt (the hardest one to find)" },
  {
    code: LAUNCH_DEAL,
    percentOff: 25,
    maxRedemptions: 100,
    // Product Hunt launch deal: works and is shown from launch (Tue Dec 29, 12:01am PT) until it expires (Fri Jan 1, 12am PT).
    startsAt: "2026-12-29T08:01:00Z",
    expiresAt: "2027-01-01T08:00:00Z",
    hiddenIn:
      "not hidden: the Product Hunt launch bar, and /pricing + checkout for visitors from Product Hunt (?ref=producthunt or utm_source=producthunt), only between startsAt and expiresAt, and only while Stripe has the code on with uses left",
  },
];

/** Is a dated code inside its real window at `now` (start inclusive, expiry exclusive)? Codes without dates never are. Pure. */
export function dealLive(p: Pick<Promo, "startsAt" | "expiresAt">, now: number): boolean {
  if (!p.startsAt || !p.expiresAt) return false;
  return now >= Date.parse(p.startsAt) && now < Date.parse(p.expiresAt);
}

export const promo = (code: string) => PROMOS.find((p) => p.code === code)!;
export const promoLabel = (p: Promo) => (p.percentOff ? `${p.percentOff}% off` : `$${(p.amountOffCents ?? 0) / 100} off`);

/* ------------------------------------------------------------------------------------------------------------------
 * The launch deal as the site may show it: only what the browser needs (no other code), and only while Stripe really
 * accepts the code (switched on, not expired, uses left). Passed as props from server components to components/PhDeal.
 * ---------------------------------------------------------------------------------------------------------------- */

/** "N uses left" is shown only when the real number is this low (and above zero). */
export const DEAL_LEFT_SHOWN_AT = 25;

export type LaunchDeal = {
  code: string;
  percentOff: number;
  startsAt: string;
  expiresAt: string;
  /** Real uses left in Stripe, only when it's DEAL_LEFT_SHOWN_AT or fewer; null otherwise (or when not known). */
  left: number | null;
};

/** What Stripe says about a promotion code (the fields we read). */
export type StripeCodeState = { active: boolean; expires_at: number | null; max_redemptions: number | null; times_redeemed: number };

/** How early a dated code is switched on, so a cron run a little ahead of the minute still opens it on time. */
export const ACTIVATE_EARLY_MS = 2 * 60_000;

/**
 * The deal to show, or null. `stripeCode` is the promotion code from Stripe, null when it doesn't exist there, or
 * "no-stripe" when Stripe isn't configured (local demo: checkout doesn't go through Stripe, so nothing is refused). Pure.
 */
export function launchDealView(p: Promo, stripeCode: StripeCodeState | null | "no-stripe", now: number): LaunchDeal | null {
  if (!p.startsAt || !p.expiresAt || !p.percentOff) return null;
  // Never before it's switched on (so the code isn't in any page early), never after it ends.
  if (now < Date.parse(p.startsAt) - ACTIVATE_EARLY_MS || now >= Date.parse(p.expiresAt)) return null;
  let left: number | null = null;
  if (stripeCode !== "no-stripe") {
    if (!stripeCode || !stripeCode.active) return null;
    if (stripeCode.expires_at != null && stripeCode.expires_at * 1000 <= now) return null;
    const remaining = (stripeCode.max_redemptions ?? p.maxRedemptions) - stripeCode.times_redeemed;
    if (remaining <= 0) return null;
    left = remaining <= DEAL_LEFT_SHOWN_AT ? remaining : null;
  }
  return { code: p.code, percentOff: p.percentOff, startsAt: p.startsAt, expiresAt: p.expiresAt, left };
}

/**
 * The launch deal for pages, read from Stripe and cached for a few minutes (tag "slots": refreshed after every payment,
 * and by /api/cron/promos when it switches the code on). If Stripe can't be read, nothing is shown.
 */
export async function getLaunchDeal(): Promise<LaunchDeal | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag("slots");
  const p = promo(LAUNCH_DEAL);
  const now = Date.now();
  // Outside its window there's nothing to ask Stripe.
  if (!launchDealView(p, "no-stripe", now)) return null;
  const s = stripe();
  if (!s) return launchDealView(p, "no-stripe", now);
  try {
    const found = await s.promotionCodes.list({ code: p.code, limit: 1 }, { timeout: 5000, maxNetworkRetries: 1 });
    return launchDealView(p, found.data[0] ?? null, now);
  } catch (e) {
    console.error("[promos] couldn't read the launch code from Stripe; not showing it", e);
    return null;
  }
}

/* ------------------------------------------------------------------------------------------------------------------
 * Scheduled start. A dated code is created switched off with metadata.starts_at; activatePromos switches it on once, at
 * that moment (metadata.activated records it, so a code the founder later switches off by hand stays off).
 * ---------------------------------------------------------------------------------------------------------------- */

export type StripeCodeForStart = StripeCodeState & { id: string; metadata?: Record<string, string> | null };

/** Should the cron switch this code on now? Once, from its start (a couple of minutes early at most), never after expiry. Pure. */
export function dueToActivate(p: Promo, c: StripeCodeForStart | null, now: number): boolean {
  if (!c || c.active || !p.startsAt) return false;
  if (c.metadata?.activated) return false;
  if (c.expires_at != null && c.expires_at * 1000 <= now) return false;
  return now >= Date.parse(p.startsAt) - ACTIVATE_EARLY_MS;
}

/** Switch on every dated code whose start has come. Returns one line per dated code. */
export async function activatePromos(now = Date.now()): Promise<{ lines: string[]; changed: boolean }> {
  const s = stripe();
  if (!s) return { lines: ["Stripe is not configured."], changed: false };
  const lines: string[] = [];
  let changed = false;
  for (const p of PROMOS.filter((x) => x.startsAt)) {
    try {
      const [c] = (await s.promotionCodes.list({ code: p.code, limit: 1 })).data;
      if (!c) {
        lines.push(`${p.code}: not in Stripe yet (create it on /admin/promos)`);
      } else if (dueToActivate(p, c, now)) {
        await s.promotionCodes.update(c.id, { active: true, metadata: { ...(c.metadata ?? {}), activated: new Date(now).toISOString() } });
        lines.push(`${p.code}: switched on`);
        changed = true;
      } else {
        lines.push(`${p.code}: ${c.active ? "on" : "off"}`);
      }
    } catch (e) {
      console.error("[promos] activation failed", p.code, e);
      lines.push(`${p.code}: FAILED`);
    }
  }
  return { lines, changed };
}
