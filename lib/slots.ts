import "server-only";
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { START_SLOTS, slotPrices, type Slots } from "@/lib/ladder";

/**
 * Orders that took a slot: real money only. Paid or partly refunded, in live mode, for more than $0 (a 100%-off
 * internal test code isn't a sale). Refunded, disputed, test-mode and unpaid orders never count. Upgrades count as Pro
 * sales. With `before`, only orders paid before that moment (what the price was then).
 */
async function soldCounts(before?: Date) {
  const db = await getDb();
  const O = schema.orders;
  const rows = await db
    .select({ tier: O.tier, n: sql<number>`count(*)::int` })
    .from(O)
    .where(and(inArray(O.status, ["paid", "partially_refunded"]), eq(O.livemode, true), gt(O.amountCents, 0), before ? lt(O.paidAt, before) : undefined))
    .groupBy(O.tier);
  const n = (t: string) => rows.find((r) => r.tier === t)?.n ?? 0;
  return { snapshot: n("snapshot"), pro: n("pro") + n("upgrade"), dfy: n("dfy") };
}

/** How long a checkout page's price is honoured after the price moves up (see honouredPriceCents in lib/money). */
export const PRICE_GRACE_MS = 30 * 60 * 1000;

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

/** Call after a payment or refund so every page shows the new price at once. */
export function refreshSlots() {
  try {
    revalidateTag("slots", { expire: 0 });
  } catch (e) {
    console.error("[slots] revalidate failed", e);
  }
}
