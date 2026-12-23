import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { START_SLOTS, slotPrices, type Slots } from "@/lib/ladder";

/** Orders that took a slot: real money only (paid, or partly refunded, in live mode). Upgrades count as Pro sales. */
async function soldCounts() {
  const db = await getDb();
  const rows = await db
    .select({ tier: schema.orders.tier, n: sql<number>`count(*)::int` })
    .from(schema.orders)
    .where(and(inArray(schema.orders.status, ["paid", "partially_refunded"]), eq(schema.orders.livemode, true)))
    .groupBy(schema.orders.tier);
  const n = (t: string) => rows.find((r) => r.tier === t)?.n ?? 0;
  return { snapshot: n("snapshot"), pro: n("pro") + n("upgrade"), dfy: n("dfy") };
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
