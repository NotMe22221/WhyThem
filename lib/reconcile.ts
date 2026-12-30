import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { onCheckoutCompleted } from "@/lib/fulfill";

/**
 * Safety net for missed Stripe webhooks: ask Stripe directly whether a checkout was paid and, if so, run the same
 * idempotent fulfilment the webhook runs (onCheckoutCompleted is safe to call any number of times, alongside the webhook).
 * Used when a buyer lands back on their page, by the license reveal while it waits, and by the resume cron.
 */
type OrderRow = typeof schema.orders.$inferSelect;
const WAITING = ["pending", "processing"];

/** Returns true when Stripe says the session is paid and fulfilment ran. Never throws. */
export async function reconcileOrder(order: Pick<OrderRow, "id" | "status" | "stripeCheckoutSessionId">): Promise<boolean> {
  try {
    const s = stripe();
    if (!s || !order.stripeCheckoutSessionId || !WAITING.includes(order.status)) return false;
    const session = await s.checkout.sessions.retrieve(order.stripeCheckoutSessionId);
    if (session.metadata?.orderId !== order.id) return false;
    if (session.status !== "complete") return false;
    if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return false;
    await onCheckoutCompleted(s, session);
    console.warn(`[reconcile] order ${order.id} fulfilled from Stripe directly (webhook missing or late)`);
    return true;
  } catch (e) {
    console.error("[reconcile] failed for order", order.id, (e as Error).message);
    return false;
  }
}

/** The newest waiting order for a report (the buyer's return page). */
export async function reconcileForReport(reportId: string): Promise<boolean> {
  const db = await getDb();
  const O = schema.orders;
  const [order] = await db
    .select({ id: O.id, status: O.status, stripeCheckoutSessionId: O.stripeCheckoutSessionId })
    .from(O)
    .where(and(eq(O.reportId, reportId), inArray(O.status, WAITING), isNotNull(O.stripeCheckoutSessionId)))
    .orderBy(desc(O.createdAt))
    .limit(1);
  return order ? reconcileOrder(order) : false;
}

/** Cron sweep: waiting orders from the last 3 days that are at least 2 minutes old (the webhook usually wins before that). */
export async function reconcilePendingOrders(limit = 15): Promise<number> {
  const db = await getDb();
  const O = schema.orders;
  const now = Date.now();
  const rows = await db
    .select({ id: O.id, status: O.status, stripeCheckoutSessionId: O.stripeCheckoutSessionId })
    .from(O)
    .where(and(inArray(O.status, WAITING), isNotNull(O.stripeCheckoutSessionId), gte(O.createdAt, new Date(now - 3 * 864e5)), lte(O.createdAt, new Date(now - 2 * 60_000))))
    .orderBy(desc(O.createdAt))
    .limit(limit);
  let n = 0;
  for (const o of rows) if (await reconcileOrder(o)) n++;
  return n;
}
