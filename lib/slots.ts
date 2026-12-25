import "server-only";
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { EMPTY_HISTORY, START_SLOTS, replayHistory, replayRises, slotPrices, type LadderHistory, type LadderTier, type PriceRiseEvent, type Slots } from "@/lib/ladder";
import { PRICE_GRACE_MS } from "@/lib/money";

/**
 * Orders that took a slot: real money only. Paid or partly refunded, in live mode, for more than $0 (a 100%-off
 * internal test code isn't a sale). Refunded, disputed, test-mode and unpaid orders never count. Upgrades count as Pro
 * sales. With `before`, only orders paid before that moment (what the price was then).
 */
const counted = (before?: Date) => {
  const O = schema.orders;
  return and(inArray(O.status, ["paid", "partially_refunded"]), eq(O.livemode, true), gt(O.amountCents, 0), before ? lt(O.paidAt, before) : undefined);
};

async function soldCounts(before?: Date) {
  const db = await getDb();
  const O = schema.orders;
  const rows = await db
    .select({ tier: O.tier, n: sql<number>`count(*)::int` })
    .from(O)
    .where(counted(before))
    .groupBy(O.tier);
  const n = (t: string) => rows.find((r) => r.tier === t)?.n ?? 0;
  return { snapshot: n("snapshot"), pro: n("pro") + n("upgrade"), dfy: n("dfy") };
}

/** Prices as they were PRICE_GRACE_MS ago: the lowest price a buyer can legitimately still have on screen. */
export async function recentSlots(): Promise<Slots> {
  return slotPrices(await soldCounts(new Date(Date.now() - PRICE_GRACE_MS)));
}

/** Live prices for checkout: always read from the database, never cached. */
export async function liveSlots(): Promise<Slots> {
  return slotPrices(await soldCounts());
}

/** Prices for pages and emails: cached for a few minutes, refreshed immediately after every payment. */
export async function getSlots(): Promise<Slots> {
  "use cache";
  cacheLife("minutes");
  cacheTag("slots");
  try {
    return slotPrices(await soldCounts());
  } catch (e) {
    console.error("[slots] falling back to starting prices", e);
    return START_SLOTS;
  }
}

/** Prices as they were at a moment in the past (e.g. what a free-check lead saw when their check finished). */
export async function slotsAt(at: Date): Promise<Slots> {
  return slotPrices(await soldCounts(at));
}

export type Ladder = { sold: Record<LadderTier, number>; history: LadderHistory };

/**
 * Everything the price ladder shows: sales per product and the prices earlier steps really sold at (the same counted
 * orders as the prices, replayed oldest first). Cached like getSlots and refreshed with it after every payment.
 */
export async function getLadder(): Promise<Ladder> {
  "use cache";
  cacheLife("minutes");
  cacheTag("slots");
  try {
    const db = await getDb();
    const O = schema.orders;
    const rows = await db.select({ tier: O.tier }).from(O).where(counted()).orderBy(O.paidAt, O.createdAt);
    const history = replayHistory(rows);
    const n = (t: string) => rows.filter((r) => r.tier === t).length;
    return { sold: { snapshot: n("snapshot"), pro: n("pro") + n("upgrade"), dfy: n("dfy") }, history };
  } catch (e) {
    console.error("[slots] ladder falling back to starting prices", e);
    return { sold: { snapshot: 0, pro: 0, dfy: 0 }, history: EMPTY_HISTORY };
  }
}

/**
 * The price rises since `since`, with when and why each happened, replayed from the counted orders (every one, oldest
 * first, so the guard rails apply as they did then). Not cached: for the hourly nurture run (price-rise emails).
 */
export async function recentRises(since: Date): Promise<PriceRiseEvent[]> {
  const db = await getDb();
  const O = schema.orders;
  const rows = await db.select({ tier: O.tier, paidAt: O.paidAt, createdAt: O.createdAt }).from(O).where(counted()).orderBy(O.paidAt, O.createdAt);
  const rises = replayRises(rows.map((r) => ({ tier: r.tier, at: new Date(r.paidAt ?? r.createdAt).getTime() })));
  return rises.filter((e) => e.at >= since.getTime());
}

/** Call after a payment or refund so every page shows the new price at once. */
export function refreshSlots() {
  try {
    revalidateTag("slots", { expire: 0 });
  } catch (e) {
    console.error("[slots] revalidate failed", e);
  }
}
