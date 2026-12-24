import "server-only";
import crypto from "node:crypto";
import { and, eq, like, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { commissionTargetCents, disputeTakesMoney } from "@/lib/money";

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
  const meta = (order.metadata ?? {}) as { ref?: string; agencyDomain?: string; topUpAgencyId?: string };
  const ref = meta.ref;
  if (!ref || !REF_RE.test(ref) || order.amountCents <= 0) return;
  const db = await getDb();
  const [agency] = await db
    .select({ id: schema.agencies.id, email: schema.agencies.contactEmail, customerId: schema.agencies.customerId, domain: schema.agencies.domain })
    .from(schema.agencies)
    .where(eq(schema.agencies.refCode, ref));
  if (!agency) return;
  if (isSelfReferral(agency, { agencyId: order.agencyId, customerId: order.customerId, agencyDomain: meta.agencyDomain, topUpAgencyId: meta.topUpAgencyId }, buyerEmail)) return;
  const [dup] = await db
    .select({ id: schema.costLedger.id })
    .from(schema.costLedger)
    .where(and(eq(schema.costLedger.orderId, order.id), eq(schema.costLedger.operation, "referral_commission")))
    .limit(1);
  if (dup) return;
  // On what Stripe actually charged (order.amountCents is recorded from the paid session, promotion codes included).
  const commission = Math.round(order.amountCents * REFERRAL_RATE) / 100;
  await db.insert(schema.costLedger).values({ orderId: order.id, provider: "other", operation: "referral_commission", costUsd: commission.toFixed(6), category: "marketing", note: `referral:${agency.id}` });
}

/**
 * No commission on an agency's own purchases (terms: "purchases by the referrer itself"): its own account or pack
 * top-up, its customer record, its contact email, or an email or pack at its own domain.
 */
export function isSelfReferral(
  agency: { id: string; email: string | null; customerId: string | null; domain: string | null },
  order: { agencyId?: string | null; customerId?: string | null; agencyDomain?: string | null; topUpAgencyId?: string | null },
  buyerEmail: string,
) {
  if (order.agencyId === agency.id || order.topUpAgencyId === agency.id) return true;
  if (order.customerId && order.customerId === agency.customerId) return true;
  const buyer = buyerEmail.trim().toLowerCase();
  if (agency.email && buyer && agency.email.trim().toLowerCase() === buyer) return true;
  const domain = agency.domain?.trim().toLowerCase();
  if (domain) {
    if (order.agencyDomain?.trim().toLowerCase() === domain) return true;
    const buyerDomain = buyer.split("@")[1] ?? "";
    if (buyerDomain && (buyerDomain === domain || buyerDomain.endsWith(`.${domain}`))) return true;
  }
  return false;
}

/**
 * Keep an order's commission equal to what it should be now: reduced pro rata by refunds (partial ones too), zero
 * while a dispute holds the money, restored if the dispute is won. Writes one adjustment row for the difference.
 */
export async function syncReferral(orderId: string) {
  const db = await getDb();
  const rows = await db
    .select({ costUsd: schema.costLedger.costUsd, note: schema.costLedger.note, operation: schema.costLedger.operation })
    .from(schema.costLedger)
    .where(and(eq(schema.costLedger.orderId, orderId), like(schema.costLedger.operation, "referral_%")));
  const paid = rows.find((r) => r.operation === "referral_commission");
  if (!paid) return;
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!o) return;
  const dispute = (o.metadata as { dispute?: { status?: string } } | null)?.dispute;
  const target = commissionTargetCents(o.amountCents, o.refundedCents, o.status === "disputed" && disputeTakesMoney(dispute?.status), REFERRAL_RATE);
  const current = Math.round(rows.reduce((s, r) => s + Number(r.costUsd), 0) * 100);
  const delta = target - current;
  if (delta === 0) return;
  await db.insert(schema.costLedger).values({
    orderId,
    provider: "other",
    operation: delta < 0 ? "referral_reversal" : "referral_reinstated",
    costUsd: (delta / 100).toFixed(6),
    category: "marketing",
    note: paid.note,
  });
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
