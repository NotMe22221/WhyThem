import "server-only";
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { EMPTY_HISTORY, START_SLOTS, replayHistory, replayRises, slotPrices, type LadderHistory, type LadderTier, type PriceRiseEvent, type Slots } from "@/lib/ladder";
import { PRICE_GRACE_MS } from "@/lib/money";
import { ladderUnits } from "@/lib/pipeline/presets";

/**
 * Orders that took slots: real money only. Paid or partly refunded, in live mode, for more than $0 (a 100%-off
 * internal test code isn't a sale). Refunded, disputed, test-mode and unpaid orders never count. The ladder counts
 * REPORTS SOLD: upgrades count as one Pro Report, a license as its number of reports of its tier (lib/pipeline/presets
 * ladderUnits), and running a report with a license ($0, test-mode order) never counts. With `before`, only orders
 * paid before that moment (what the price was then).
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
  return reportsSold(rows);
}

/** Reports sold per ladder product from order counts per tier (licenses count their reports). Pure. */
export function reportsSold(rows: readonly { tier: string; n: number }[]): Record<LadderTier, number> {
  const sold: Record<LadderTier, number> = { snapshot: 0, pro: 0, dfy: 0 };
  for (const r of rows) {
    const u = ladderUnits(r.tier);
    if (u) sold[u.tier] += u.n * r.n;
  }
  return sold;
}

/** One entry per report sold, oldest first (a license becomes its N reports), for the ladder replays. Pure. */
export function perReport<T extends { tier: string }>(rows: readonly T[]): (T & { tier: string })[] {
  return rows.flatMap((r) => {
    const u = ladderUnits(r.tier);
    return u ? Array.from({ length: u.n }, () => ({ ...r, tier: u.tier })) : [];
  });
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
 * Everything the price ladder shows: reports sold per product and the prices earlier steps really sold at (the same counted
 * orders as the prices, replayed oldest first). Cached like getSlots and refreshed with it after every payment.
 */
export async function getLadder(): Promise<Ladder> {
  "use cache";
  cacheLife("minutes");
  cacheTag("slots");
  try {
    const db = await getDb();
    const O = schema.orders;
    const rows = perReport(await db.select({ tier: O.tier }).from(O).where(counted()).orderBy(O.paidAt, O.createdAt));
    const history = replayHistory(rows);
    return { sold: reportsSold(rows.map((r) => ({ tier: r.tier, n: 1 }))), history };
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
  const rises = replayRises(perReport(rows).map((r) => ({ tier: r.tier, at: new Date(r.paidAt ?? r.createdAt).getTime() })));
  return mergeSimultaneousRises(rises).filter((e) => e.at >= since.getTime());
}

/**
 * One order can move a price more than one step (a 20-report license fills two): its rises share one timestamp. They
 * are one rise to a buyer, from the price just before the order to the price after it, so the price-rise email never
 * quotes an in-between step that nobody could buy at (e.g. "$79 to $109" when it was $49 a moment earlier). Rises of a
 * product at the same moment merge into one: the first one's old price and prices-before, the last one's new price,
 * "step" if any of them was this product's own step. Order kept (first occurrence). Pure.
 */
export function mergeSimultaneousRises(rises: readonly PriceRiseEvent[]): PriceRiseEvent[] {
  const out: PriceRiseEvent[] = [];
  const at = new Map<string, number>();
  for (const e of rises) {
    const k = `${e.tier}:${e.at}`;
    const i = at.get(k);
    if (i === undefined) {
      at.set(k, out.length);
      out.push({ ...e });
      continue;
    }
    const m = out[i];
    out[i] = { ...m, toCents: Math.max(m.toCents, e.toCents), reason: m.reason === "step" || e.reason === "step" ? "step" : "guard" };
  }
  return out;
}

/** Call after a payment or refund so every page shows the new price at once. */
export function refreshSlots() {
  try {
    revalidateTag("slots", { expire: 0 });
  } catch (e) {
    console.error("[slots] revalidate failed", e);
  }
}
