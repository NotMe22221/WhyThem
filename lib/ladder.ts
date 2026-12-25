/**
 * Slot pricing ("start low, go high"), pure and client-safe so it can be unit-tested and shown anywhere.
 * Each product starts low and rises STEP after every PER real sales, up to MAX. Prices only move because of
 * real paid orders: no timers, no invented scarcity.
 */
export const LADDER = {
  STEP_CENTS: 3000,
  PER_SLOT: 10,
  MAX_CENTS: 50000,
  start: { snapshot: 900, pro: 4900, dfy: 19900 } as const,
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

/**
 * The list price each earlier step of a product had (by step index; lo = hi unless a guard rail moved it mid-step). A
 * step counts every real paid order, including ones at a held price (lib/price-hold) or with a promotion code, so this
 * is the step's price, not what every buyer in it paid.
 */
export type StepPrices = { lo: number; hi: number }[];
export type LadderHistory = Record<LadderTier, StepPrices>;
export const EMPTY_HISTORY: LadderHistory = { snapshot: [], pro: [], dfy: [] };

/**
 * Replay real paid orders, oldest first, to find the list price every step of every product had. Uses slotPrices on the
 * counts before each sale, so the guard rails apply exactly as they did then. Upgrades count as Pro sales (as in
 * lib/slots). Other tiers (agency packs, re-runs) are ignored. Pure.
 */
export function replayHistory(orders: readonly { tier: string }[]): LadderHistory {
  const counts: Record<LadderTier, number> = { snapshot: 0, pro: 0, dfy: 0 };
  const h: LadderHistory = { snapshot: [], pro: [], dfy: [] };
  for (const o of orders) {
    const t = ladderTier(o.tier);
    if (!t) continue;
    const price = slotPrices(counts)[t].priceCents;
    const i = Math.floor(counts[t] / LADDER.PER_SLOT);
    const cur = h[t][i];
    h[t][i] = cur ? { lo: Math.min(cur.lo, price), hi: Math.max(cur.hi, price) } : { lo: price, hi: price };
    counts[t]++;
  }
  return h;
}

/** A moment a product's price went up, replayed from real paid orders (lib/slots recentRises). */
export type PriceRiseEvent = {
  tier: LadderTier;
  /** When the order that moved it was paid (ms). */
  at: number;
  fromCents: number;
  toCents: number;
  /**
   * "step": this product's step filled (every PER_SLOT paid orders); "guard": another product's sale moved it, i.e. the
   * Pro Report went up and the Snapshot (kept $30+ below it) or done-for-you (kept $100+ above it) followed.
   */
  reason: "step" | "guard";
  /** Every product's price just before the rise. */
  before: Record<LadderTier, number>;
};

const ladderTier = (tier: string): LadderTier | null => (tier === "upgrade" ? "pro" : tier === "snapshot" || tier === "pro" || tier === "dfy" ? tier : null);

/** Every price rise, oldest first: the same replay as replayHistory, with when and why each price moved. Pure. */
export function replayRises(orders: readonly { tier: string; at: number }[]): PriceRiseEvent[] {
  const counts: Record<LadderTier, number> = { snapshot: 0, pro: 0, dfy: 0 };
  const out: PriceRiseEvent[] = [];
  let prev = slotPrices(counts);
  for (const o of orders) {
    const t = ladderTier(o.tier);
    if (!t) continue;
    counts[t]++;
    const next = slotPrices(counts);
    const before = { snapshot: prev.snapshot.priceCents, pro: prev.pro.priceCents, dfy: prev.dfy.priceCents };
    for (const k of ["snapshot", "pro", "dfy"] as const) {
      if (next[k].priceCents > prev[k].priceCents) out.push({ tier: k, at: o.at, fromCents: prev[k].priceCents, toCents: next[k].priceCents, reason: k === t ? "step" : "guard", before });
    }
    prev = next;
  }
  return out;
}

export type LadderView = {
  tier: LadderTier;
  priceCents: number;
  sold: number;
  /** Slots left at the current price; null when a guard rail holds the price or it's at the cap. */
  left: number | null;
  /** The next one or two prices, exactly as slotPrices would set them after the next 10 and 20 sales of this product. */
  next: number[];
  /** The last (up to) two finished (filled) steps, with their list price(s). */
  earlier: { index: number; lo: number; hi: number }[];
  /** Finished steps before those two. */
  moreEarlier: number;
  capped: boolean;
};

/**
 * What the price ladder shows for one product. Every number is real: the sold count and left come from paid orders
 * (every real paid order, held-price and code-discounted ones included), earlier steps' list prices from replayHistory,
 * and the next prices from slotPrices itself (so the guard rails that keep the Snapshot $30+ below Pro and done-for-you
 * $100+ above it are respected). Pure.
 */
export function ladderView(sold: Record<LadderTier, number>, tier: LadderTier, history: LadderHistory = EMPTY_HISTORY): LadderView {
  const cur = slotPrices(sold)[tier];
  const step = Math.floor(sold[tier] / LADDER.PER_SLOT);
  const next: number[] = [];
  if (cur.left != null && cur.nextCents != null) {
    let prev = cur.priceCents;
    for (let k = 1; k <= 2; k++) {
      const p = slotPrices({ ...sold, [tier]: (step + k) * LADDER.PER_SLOT })[tier].priceCents;
      if (p <= prev) break;
      next.push(p);
      prev = p;
    }
  }
  const done = Array.from({ length: step }, (_, i) => ({ index: i, ...history[tier][i] })).filter((s): s is { index: number; lo: number; hi: number } => s.lo != null && s.hi != null);
  const earlier = done.slice(-2);
  return {
    tier,
    priceCents: cur.priceCents,
    sold: sold[tier],
    left: cur.left,
    next,
    earlier,
    moreEarlier: Math.max(0, step - earlier.length),
    capped: cur.priceCents >= LADDER.MAX_CENTS,
  };
}

/** "$49" or "$19–$39" for a step whose list price changed while it filled. */
export const stepPrice = (s: { lo: number; hi: number }) => (s.lo === s.hi ? dollars(s.lo) : `${dollars(s.lo)}–${dollars(s.hi)}`);

/** "7 of 10 left at $49, then $79, then $109", or null when there's nothing honest to say. */
export function ladderLine(v: LadderView) {
  if (v.left == null || !v.next.length) return null;
  return `${v.left} of ${LADDER.PER_SLOT} left at ${dollars(v.priceCents)}, then ${v.next.map(dollars).join(", then ")}`;
}

