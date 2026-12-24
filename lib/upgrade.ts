import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, tokenOk } from "@/lib/reports";
import { TIERS } from "@/lib/pipeline/presets";

/** An upgrade always charges at least this much, whatever the Snapshot cost (Stripe can't take $0). */
export const MIN_UPGRADE_CENTS = 1000;

/** What a Snapshot buyer actually paid (minus refunds) counts toward the Pro Report, leaving at least MIN_UPGRADE_CENTS to pay. */
export async function upgradeCreditCents(snapshot: { orderId: string | null }, proCents: number) {
  if (!snapshot.orderId) return 0;
  const db = await getDb();
  const [o] = await db.select({ amount: schema.orders.amountCents, refunded: schema.orders.refundedCents, addons: schema.orders.addons }).from(schema.orders).where(eq(schema.orders.id, snapshot.orderId));
  if (!o) return 0;
  // The re-run add-on isn't part of the report price, so it isn't credited.
  const paid = o.amount - o.refunded - ((o.addons ?? []).includes("rerun") ? TIERS.rerun.priceCents : 0);
  return Math.max(0, Math.min(paid, proCents - MIN_UPGRADE_CENTS));
}

/**
 * A paid, completed Snapshot (not agency, not a re-run) that hasn't been upgraded yet. Returns it, or null.
 * A re-run shares its parent's order, so upgrading it would credit the same payment twice.
 */
export async function upgradableSnapshot(id: string | null | undefined, token: string | null | undefined) {
  if (!id || !token) return null;
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, token) || r.kind !== "snapshot" || r.status !== "complete" || r.agencyId || !r.orderId || r.source === "rerun") return null;
  const db = await getDb();
  const [o] = await db.select({ status: schema.orders.status }).from(schema.orders).where(eq(schema.orders.id, r.orderId));
  if (!o || !["paid", "dev_unpaid"].includes(o.status)) return null;
  const [done] = await db
    .select({ id: schema.reports.id })
    .from(schema.reports)
    .where(
      and(
        eq(schema.reports.parentReportId, r.id),
        eq(schema.reports.source, "upgrade"),
        inArray(schema.reports.status, ["queued", "site_analysis", "prompting", "running_engines", "extracting", "scoring", "recommending", "complete"]),
      ),
    )
    .limit(1);
  return done ? null : r;
}
