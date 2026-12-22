import "server-only";
import crypto from "node:crypto";
import { and, eq, like, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/** Agencies earn this share of every purchase made through their referral link. */
export const REFERRAL_RATE = 0.3;
export const REF_COOKIE = "wt_ref";
export const REF_RE = /^[a-z0-9]{6,12}$/;

/** Each agency's referral code; created on first use. */
export async function ensureRefCode(agencyId: string) {
  const db = await getDb();
  const [a] = await db.select({ refCode: schema.agencies.refCode }).from(schema.agencies).where(eq(schema.agencies.id, agencyId));
  if (a?.refCode) return a.refCode;
  for (let i = 0; i < 5; i++) {
    const code = crypto.randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
    if (code.length < 6) continue;
    try {
      await db.update(schema.agencies).set({ refCode: code }).where(eq(schema.agencies.id, agencyId));
      return code;
    } catch {
      // unique collision: try another
    }
  }
  throw new Error("could not create referral code");
}

/** After a paid order: record the referrer's commission as a marketing cost (owed, paid out manually). */
export async function recordReferral(order: typeof schema.orders.$inferSelect, buyerEmail: string) {
  const ref = (order.metadata as { ref?: string } | null)?.ref;
  if (!ref || !REF_RE.test(ref) || order.amountCents <= 0) return;
  const db = await getDb();
  const [agency] = await db
    .select({ id: schema.agencies.id, email: schema.agencies.contactEmail, customerId: schema.agencies.customerId })
    .from(schema.agencies)
    .where(eq(schema.agencies.refCode, ref));
  if (!agency) return;
  // No self-referrals: the agency buying for itself, or its own email/customer.
  if (order.agencyId === agency.id || (order.customerId && order.customerId === agency.customerId)) return;
  if (agency.email && buyerEmail && agency.email.toLowerCase() === buyerEmail.toLowerCase()) return;
  const [dup] = await db
    .select({ id: schema.costLedger.id })
    .from(schema.costLedger)
    .where(and(eq(schema.costLedger.orderId, order.id), eq(schema.costLedger.operation, "referral_commission")))
    .limit(1);
  if (dup) return;
  const commission = Math.round(order.amountCents * REFERRAL_RATE) / 100;
  await db.insert(schema.costLedger).values({ orderId: order.id, provider: "other", operation: "referral_commission", costUsd: commission.toFixed(6), category: "marketing", note: `referral:${agency.id}` });
}

/** Full refund → reverse the commission (once). */
export async function reverseReferral(orderId: string) {
  const db = await getDb();
  const rows = await db
    .select({ costUsd: schema.costLedger.costUsd, note: schema.costLedger.note, operation: schema.costLedger.operation })
    .from(schema.costLedger)
    .where(and(eq(schema.costLedger.orderId, orderId), like(schema.costLedger.operation, "referral_%")));
  const paid = rows.find((r) => r.operation === "referral_commission");
  if (!paid || rows.some((r) => r.operation === "referral_reversal")) return;
  await db.insert(schema.costLedger).values({ orderId, provider: "other", operation: "referral_reversal", costUsd: (-Number(paid.costUsd)).toFixed(6), category: "marketing", note: paid.note });
}

/** Commission totals per agency (owed = earned minus reversals). */
export async function referralTotals(agencyId?: string) {
  const db = await getDb();
  const rows = await db
    .select({
      note: schema.costLedger.note,
      usd: sql<number>`sum(${schema.costLedger.costUsd})::float`,
      sales: sql<number>`(count(*) filter (where ${schema.costLedger.operation} = 'referral_commission'))::int`,
    })
    .from(schema.costLedger)
    .where(agencyId ? eq(schema.costLedger.note, `referral:${agencyId}`) : like(schema.costLedger.note, "referral:%"))
    .groupBy(schema.costLedger.note);
  return rows.map((r) => ({ agencyId: (r.note ?? "").replace("referral:", ""), usd: Number(r.usd), sales: r.sales }));
}
