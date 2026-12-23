/**
 * Slot pricing ("start low, go high"), pure and client-safe so it can be unit-tested and shown anywhere.
 * Each product starts low and rises STEP after every PER real sales, up to MAX. Prices only move because of
 * real paid orders: no timers, no invented scarcity.
 */
export const LADDER = {
  STEP_CENTS: 3000,
  PER_SLOT: 10,
  MAX_CENTS: 50000,
  start: { snapshot: 1900, pro: 4900, dfy: 19900 } as const,
};
export type LadderTier = keyof typeof LADDER.start;

export type TierSlots = {
  priceCents: number;
  /** Paid sales so far for this product. */
  sold: number;
  /** Slots left at the current price, or null when the price is held by the guard rails or at the cap. */
  left: number | null;
  /** Price after this batch of slots, or null at the cap. */
  nextCents: number | null;
};
export type Slots = Record<LadderTier, TierSlots>;

const raw = (tier: LadderTier, sold: number) => Math.min(LADDER.MAX_CENTS, LADDER.start[tier] + Math.floor(sold / LADDER.PER_SLOT) * LADDER.STEP_CENTS);

/**
 * Prices for every product from the sales counts. Guard rails keep the line-up sensible whatever sells:
 * the Snapshot always costs at least $30 less than the Pro Report, and done-for-you (which includes a Pro Report)
 * always costs at least $100 more.
 */
export function slotPrices(sold: Record<LadderTier, number>): Slots {
  const pro = raw("pro", sold.pro);
  // Guard rails, applied to any price (current or next) of the other two products.
  const guard = { snapshot: (c: number) => Math.max(LADDER.start.snapshot, Math.min(c, pro - LADDER.STEP_CENTS)), pro: (c: number) => c, dfy: (c: number) => Math.min(LADDER.MAX_CENTS, Math.max(c, pro + 10000)) };
  const one = (tier: LadderTier): TierSlots => {
    const natural = raw(tier, sold[tier]);
    const price = guard[tier](natural);
    const next = guard[tier](Math.min(LADDER.MAX_CENTS, natural + LADDER.STEP_CENTS));
    // Only promise "N left at $X, then $Y" when the price really is the ladder price and the next batch really costs more.
    const honest = price === natural && natural < LADDER.MAX_CENTS && next > price;
    return {
      priceCents: price,
      sold: sold[tier],
      left: honest ? LADDER.PER_SLOT - (sold[tier] % LADDER.PER_SLOT) : null,
      nextCents: honest ? next : null,
    };
  };
  return { snapshot: one("snapshot"), pro: one("pro"), dfy: one("dfy") };
}

/** Starting prices (what everything costs before the first sale). */
export const START_SLOTS: Slots = slotPrices({ snapshot: 0, pro: 0, dfy: 0 });

export const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** "7 left at $49, then $79" style line, or null when there's nothing honest to say. */
export function slotLine(s: TierSlots) {
  if (s.left == null || s.nextCents == null) return null;
  return `${s.left} left at ${dollars(s.priceCents)}, then ${dollars(s.nextCents)}`;
}
