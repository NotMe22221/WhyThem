/**
 * Pure money rules for orders, refunds, disputes, agency credits and referral commissions.
 * No database or Stripe calls here, so every rule is unit-tested (tests/money.test.ts).
 */
import { TIERS } from "@/lib/pipeline/presets";

/** Statuses where Stripe really took the money (refunds and disputes are subtracted separately). */
export const REVENUE_STATUSES = ["paid", "partially_refunded", "refunded", "disputed"] as const;
export const isRevenueStatus = (status: string) => (REVENUE_STATUSES as readonly string[]).includes(status);

/**
 * Statuses a Checkout payment may move from to "paid". "processing" = a delayed payment method (bank debit) that
 * hasn't cleared yet; "superseded" = an older session for the same report that we expired when the buyer pressed Pay
 * again (a copy of it can still be paid through Stripe's recovery link, and then it's real money).
 */
export const CLAIMABLE_STATUSES = ["pending", "processing", "superseded"] as const;

export type DisputeMeta = {
  id: string;
  /** Stripe's dispute status (needs_response, under_review, won, lost, warning_*). */
  status: string;
  /** Disputed amount, in our revenue terms (tax excluded). */
  amountCents: number;
  /** Stripe's dispute fees (sum of the dispute's balance transaction fees; negative entries are fees given back). */
  feeCents: number;
  /** How many balance transactions the fee was summed from (later events carry more; never go back to fewer). */
  bts?: number;
};

/** What we keep on the order's metadata about money (alongside email, domain, consent, ref, ...). */
export type OrderMoneyMeta = {
  /** The amount we asked for at checkout, before any promotion code or friend discount. */
  listCents?: number;
  /** Stripe promotion-code discount. */
  discountCents?: number;
  /** Friend-referral discount (20% of the base price), already taken off amountCents at checkout. */
  friendDiscountCents?: number;
  taxCents?: number;
  dispute?: DisputeMeta;
  creditsRevoked?: PackCredits;
  fulfilledAt?: string;
};

/**
 * Revenue for a paid Checkout Session: what Stripe actually charged (after promotion codes), minus any tax Stripe
 * collected (tax is never our revenue). Falls back to the list amount only when Stripe sent no total.
 */
export function chargedFromSession(
  session: { amount_total?: number | null; total_details?: { amount_discount?: number | null; amount_tax?: number | null } | null },
  listCents: number,
  /** What the session asked for (the order's amount), when it differs from the list price (a friend discount). */
  askedCents: number = listCents,
) {
  const taxCents = session.total_details?.amount_tax ?? 0;
  const discountCents = session.total_details?.amount_discount ?? 0;
  const total = session.amount_total ?? askedCents;
  return { amountCents: Math.max(0, total - taxCents), discountCents, taxCents, listCents };
}

/**
 * The product price a pending checkout was quoted, before the friend discount and the Snapshot upgrade credit and
 * without the $39 re-run add-on: the number to compare with today's slot price before saying "prices have gone up".
 * (amountCents alone is lower for every friend-discounted or upgrade order, though no price moved.) Pure.
 */
export function quotedProductCents(o: { amountCents: number; addons?: readonly string[] | null; metadata?: unknown }, rerunAddonCents: number) {
  const m = (o.metadata ?? {}) as { friendDiscountCents?: number; creditCents?: number };
  return o.amountCents + (m.friendDiscountCents ?? 0) + (m.creditCents ?? 0) - ((o.addons ?? []).includes("rerun") ? rerunAddonCents : 0);
}

/**
 * Convert a charge-level amount (Stripe's refund or dispute amount, which includes any tax) to our revenue terms,
 * so a full refund always equals exactly the order's revenue.
 */
export function toRevenueCents(chargeLevelCents: number, chargeAmountCents: number, revenueCents: number) {
  if (chargeLevelCents <= 0) return 0;
  if (chargeAmountCents <= 0 || chargeLevelCents >= chargeAmountCents) return revenueCents;
  return Math.min(revenueCents, Math.round((chargeLevelCents * revenueCents) / chargeAmountCents));
}

/** Order status after (possibly repeated, possibly out-of-order) refund events: Stripe's amount_refunded is cumulative. */
export function statusAfterRefund(current: string, refundedCents: number, amountCents: number) {
  if (current === "disputed") return "disputed"; // the dispute is the bigger fact; refunds are still recorded
  if (refundedCents <= 0) return current;
  return refundedCents >= amountCents ? "refunded" : "partially_refunded";
}

/** Status to return to when a dispute closes in our favour. */
export const statusWithoutDispute = (refundedCents: number, amountCents: number) =>
  refundedCents <= 0 ? "paid" : refundedCents >= amountCents ? "refunded" : "partially_refunded";

/** Disputes that took money away from us (inquiries "warning_*" don't move funds; "won" gives them back). */
export const disputeTakesMoney = (status: string | undefined) => !!status && !status.startsWith("warning_") && status !== "won";

/** Sum Stripe's dispute fees from the dispute's balance transactions (withdrawal fee, minus any fee given back). */
export const disputeFeeCents = (bts: { fee?: number | null }[] | null | undefined) => (bts ?? []).reduce((s, b) => s + (b.fee ?? 0), 0);

export type PackCredits = { snapshot: number; pro: number; teaser: number };
export const AGENCY_TIERS = ["agency3", "agency10", "agency25"] as const;
export type AgencyTier = (typeof AGENCY_TIERS)[number];
export const isAgencyTier = (t: string): t is AgencyTier => (AGENCY_TIERS as readonly string[]).includes(t);

/** Credits a pack grants (fulfillAgency uses the same numbers). */
export function packCredits(tier: AgencyTier): PackCredits {
  const n = TIERS[tier].credits;
  return { snapshot: n, pro: tier === "agency25" ? 5 : 0, teaser: n * 2 };
}

/**
 * How many of a pack's credits should be taken back, in total, given what was refunded and whether a dispute is open
 * or lost. Proportional to the refund, rounded up (a $129 starter refunded $43 loses 1 of 3 Snapshots); a dispute
 * freezes the whole pack. The agency only loses credits it still has (the caller floors at zero).
 */
export function revokeTarget(credits: PackCredits, amountCents: number, refundedCents: number, disputed: boolean): PackCredits {
  const share = disputed ? 1 : amountCents > 0 ? Math.min(1, Math.max(0, refundedCents) / amountCents) : refundedCents > 0 ? 1 : 0;
  const take = (n: number) => Math.max(0, Math.min(n, Math.ceil(n * share - 1e-9)));
  return { snapshot: take(credits.snapshot), pro: take(credits.pro), teaser: take(credits.teaser) };
}

/** Change to apply (target − already revoked). Positive = take credits away, negative = give back (dispute won). */
export const creditDelta = (target: PackCredits, already: Partial<PackCredits> | undefined): PackCredits => ({
  snapshot: target.snapshot - (already?.snapshot ?? 0),
  pro: target.pro - (already?.pro ?? 0),
  teaser: target.teaser - (already?.teaser ?? 0),
});

/** Commission an order should carry: the rate on what the buyer kept paying, nothing while a dispute holds the money. */
export function commissionTargetCents(amountCents: number, refundedCents: number, disputed: boolean, rate: number) {
  if (disputed) return 0;
  return Math.round(Math.max(0, amountCents - refundedCents) * rate);
}

/** How long a checkout page's price is honoured after the price moves up (lib/price-token signs it into the page). */
export const PRICE_GRACE_MS = 30 * 60 * 1000;

/**
 * Slot prices are fixed when the Stripe session is created, so a buyer never pays more than Stripe shows. On top of
 * that, if the price moved up while the buyer had our checkout page open, honour the price the page showed.
 * `shownCents` must come from a verified price token (lib/price-token: signed by the server when it rendered the page,
 * under PRICE_GRACE_MS old), never from the request body as such. As a second guard it's still kept between what the
 * product cost PRICE_GRACE_MS ago and the live price.
 */
export function honouredPriceCents(shownCents: number | undefined, recentCents: number, liveCents: number) {
  if (shownCents == null || !Number.isFinite(shownCents)) return liveCents;
  const floor = Math.min(recentCents, liveCents);
  return Math.min(liveCents, Math.max(floor, Math.round(shownCents)));
}
