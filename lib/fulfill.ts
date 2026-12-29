import "server-only";
import crypto from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, lt, gt, sql, type SQL } from "drizzle-orm";
import type Stripe from "stripe";
import { getDb, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { kickoff, track } from "@/lib/reports";
import { sendAdminAlert, sendAgencyWelcome, sendGenerating, sendMarketing } from "@/lib/email";
import { brandByDomain, brandLogo, brandPrimaryColor } from "@/lib/contextdev";
import { hashToken } from "@/lib/session";
import { recordReferral, syncReferral } from "@/lib/referrals";
import { refreshSlots } from "@/lib/slots";
import { recordFriendReward, referHrefFor, rewardEmail, voidFriendRewards } from "@/lib/friend-referral";
import { LicenseKeyTaken, emailLicenseKey, generateLicenseKey, issueLicense, openKey, sealKey, syncLicenseCredits } from "@/lib/licenses";
import { isLicenseId } from "@/lib/pipeline/presets";
import {
  CLAIMABLE_STATUSES,
  REVENUE_STATUSES,
  chargedFromSession,
  creditDelta,
  disputeFeeCents,
  disputeTakesMoney,
  isAgencyTier,
  packCredits,
  revokeTarget,
  statusWithoutDispute,
  toRevenueCents,
  type DisputeMeta,
  type OrderMoneyMeta,
  type PackCredits,
} from "@/lib/money";

type Order = typeof schema.orders.$inferSelect;
type Meta = OrderMoneyMeta & {
  email?: string;
  domain?: string;
  agencyDomain?: string;
  /** Agency top-up bought from the signed-in dashboard: the agency id comes from the session, never from the form. */
  topUpAgencyId?: string;
  /** Snapshot of what was paid for (CODE-2): restored onto the report when this order is the one that's paid. */
  kind?: "snapshot" | "pro";
  prompts?: { text: string; intent: string }[];
  competitors?: unknown;
  /** A refund or dispute Stripe delivered before the payment was recorded (out of order), replayed after the claim. */
  earlyRefund?: { amountRefunded: number; chargeAmount: number; pi?: string };
  earlyDispute?: EarlyDispute;
  /** Second payments for this already-paid order (e.g. a recovery-link copy): never counted, refunded by the owner. */
  duplicatePayments?: string[];
  welcomeSentAt?: string;
  dfy?: unknown;
  /** Pro -> Done-for-you upgrade (lib/dfy-upgrade): the existing Pro report the work is for. Starts no new run. */
  dfyFor?: string;
  proOrderId?: string;
  creditCents?: number;
  /** On a Pro order: the Done-for-you upgrade order that holds it (claimDfyUpgrade). */
  dfyOrderId?: string;
  /** Paid re-run (tier "rerun"): the report re-run. Its kind is in `kind`. */
  rerunOf?: string;
  /** Free re-run paid for with a friend-referral reward ($0 order). */
  rewardId?: string;
  /** Friend referral: the referrer's code and the discount given (20% of the base price). */
  friendRef?: string;
  friendDiscountCents?: number;
  /** License purchase (tier lic_*): the key, sealed (lib/licenses sealKey) until it has been shown once AND emailed. */
  licenseSealed?: string;
  licenseRevealedAt?: string;
  /** Hash of the reveal token in the success URL (only that page can reveal the key). */
  licenseRevealHash?: string;
  licenseEmailedAt?: string;
  /** Report run with a license credit ($0, tier license_run): the license it spent. */
  licenseId?: string;
};
type EarlyDispute = { id: string; status: string; amount: number; pi: string; fees: number[] };
const metaOf = (o: { metadata: unknown }) => (o.metadata ?? {}) as Meta;
const FINAL_DISPUTE = ["won", "lost", "warning_closed"];

/** jsonb merge of `patch` into orders.metadata in SQL, so concurrent writers never clobber each other's keys. */
const mergeMeta = (patch: Record<string, unknown>) => sql`coalesce(${schema.orders.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`;

/** Rows from db.execute on either driver (neon-http returns { rows }, PGlite returns { rows } too; some return arrays). */
const rowsOf = <T,>(r: unknown) => (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? [])) as T[];

/** Run slow, non-essential work after the response (Stripe wants its 200 within seconds). */
async function background(label: string, fn: () => Promise<unknown>) {
  const run = () => fn().catch((e) => console.error(`[${label}]`, e));
  try {
    const { after } = await import("next/server");
    after(run);
  } catch {
    void run(); // outside a request (scripts, tests)
  }
}

async function upsertCustomer(email: string, stripeCustomerId?: string | null, source?: string | null) {
  const db = await getDb();
  const e = email.toLowerCase();
  const [c] = await db
    .insert(schema.customers)
    .values({ email: e, stripeCustomerId: stripeCustomerId ?? null, source: source ?? null })
    .onConflictDoUpdate({ target: schema.customers.email, set: { stripeCustomerId: stripeCustomerId ?? sql`${schema.customers.stripeCustomerId}` } })
    .returning();
  return c;
}

/** Record actual Stripe fee/net from the balance transaction (fees are deducted in the contest). */
async function feeInfo(s: Stripe, paymentIntentId: string | null) {
  if (!paymentIntentId) return {};
  try {
    const pi = await s.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge.balance_transaction"] });
    const ch = pi.latest_charge as Stripe.Charge | null;
    const bt = ch?.balance_transaction as Stripe.BalanceTransaction | null;
    return { stripeChargeId: ch?.id ?? null, stripeFeeCents: bt?.fee ?? null, netCents: bt?.net ?? null };
  } catch (e) {
    console.error("[fulfill] fee lookup failed", e);
    return {};
  }
}

const piOf = (x: { payment_intent?: string | { id: string } | null }) => (typeof x.payment_intent === "string" ? x.payment_intent : (x.payment_intent?.id ?? null));

/**
 * checkout.session.completed / async_payment_succeeded. Safe to receive any number of times, in any order:
 * 1. one delivery atomically moves the order to "paid" (a conditional UPDATE, no transactions needed);
 * 2. fulfilment runs under a short lease and records `fulfilledAt`, so a retry after a crash finishes the job
 *    instead of being skipped, and two concurrent deliveries never fulfil twice.
 */
export async function onCheckoutCompleted(s: Stripe, session: Stripe.Checkout.Session) {
  const db = await getDb();
  const orderId = session.metadata?.orderId;
  if (!orderId) return;
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!order) return;
  const pi = piOf(session);
  // Delayed payment methods (bank debits): the session completes before the money arrives. Not paid yet, no slot taken,
  // no report built; async_payment_succeeded or async_payment_failed follows.
  if (session.payment_status === "unpaid") {
    await db
      .update(schema.orders)
      .set({ status: "processing", stripePaymentIntentId: pi ?? order.stripePaymentIntentId, metadata: mergeMeta({ processingSessionId: session.id }) })
      .where(and(eq(schema.orders.id, order.id), inArray(schema.orders.status, ["pending", "superseded"])));
    return;
  }
  // "no_payment_required" = a 100%-off promotion code (e.g. an internal test). It fulfils, but brings in $0 revenue.
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return;

  const meta = metaOf(order);
  const email = session.customer_details?.email ?? meta.email ?? "";
  const money = chargedFromSession(session, meta.listCents ?? order.amountCents, order.amountCents);
  const claimable = CLAIMABLE_STATUSES as readonly string[];
  if (claimable.includes(order.status) || order.status === "payment_failed") {
    const customer = email ? await upsertCustomer(email, typeof session.customer === "string" ? session.customer : null) : null;
    const fees = await feeInfo(s, pi);
    const claimed = await db
      .update(schema.orders)
      .set({
        status: "paid",
        paidAt: new Date(),
        customerId: customer?.id,
        // What Stripe actually charged (after promotion codes, without tax), never the list price.
        amountCents: money.amountCents,
        currency: session.currency ?? "usd",
        stripePaymentIntentId: pi,
        stripeCheckoutSessionId: session.id,
        livemode: session.livemode,
        ...fees,
        metadata: mergeMeta({ listCents: money.listCents, discountCents: money.discountCents, taxCents: money.taxCents }),
      })
      .where(and(eq(schema.orders.id, order.id), inArray(schema.orders.status, [...claimable, "payment_failed"])))
      .returning();
    if (claimed.length) {
      await track("order_paid", { tier: order.tier, amount: money.amountCents, list: money.listCents, livemode: session.livemode }, order.reportId ?? undefined);
      refreshSlots(); // a slot was taken: pages show the new price at once
      await replayEarlyEvents(metaOf(claimed[0]), order.id, pi);
    } else {
      // Lost the race to another delivery: if that one was a DIFFERENT payment for this order, this one is a duplicate.
      const [now] = await db.select().from(schema.orders).where(eq(schema.orders.id, order.id));
      if (now && isDuplicatePayment(now, pi)) return flagDuplicatePayment(now, pi!, session);
    }
  } else if (isDuplicatePayment(order, pi)) {
    return flagDuplicatePayment(order, pi!, session);
  }
  await fulfilOrder(order.id, { email, session });
}

/**
 * Refund and dispute events that Stripe delivered before this payment was recorded (out of order) are applied now,
 * if they belong to this payment. fulfilOrder then brings credits and commission in line with them.
 */
async function replayEarlyEvents(meta: Meta, orderId: string, pi: string | null) {
  const r = meta.earlyRefund;
  if (r && (!r.pi || r.pi === pi)) await applyRefund(orderId, r.amountRefunded, r.chargeAmount);
  const d = meta.earlyDispute;
  if (d && d.pi === pi) {
    const dispute = { id: d.id, status: d.status, amount: d.amount, payment_intent: d.pi, balance_transactions: d.fees.map((fee) => ({ fee })) };
    await onDispute(null, dispute as unknown as Stripe.Dispute);
  }
  const stray = [r?.pi, d?.pi].filter((x): x is string => !!x && x !== pi);
  if (stray.length) {
    await sendAdminAlert(
      `Refund or dispute on another payment for order ${orderId}`,
      `Order ${orderId} was just paid with ${pi ?? "no payment"}, but a refund or dispute arrived earlier for a different payment of the same order (${[...new Set(stray)].join(", ")}). It was NOT applied to this order. Check both payments in Stripe.\n\nAdmin: ${appUrl}/admin`,
    ).catch((e) => console.error("[early event alert]", e));
  }
}

/** A paid payment that isn't the one this (already paid) order recorded. */
const isDuplicatePayment = (order: Order, pi: string | null) => !!pi && order.stripePaymentIntentId !== pi && (REVENUE_STATUSES as readonly string[]).includes(order.status);

/**
 * A second, separate payment for an order that's already paid (e.g. the original session and a recovery-link copy
 * both paid). It's real money but never counted: remember it so a refund or dispute of it is never applied to the
 * order's own payment, and tell the owner (once) to refund it.
 */
async function flagDuplicatePayment(order: Order, pi: string, session: Stripe.Checkout.Session) {
  const db = await getDb();
  const O = schema.orders;
  const list = sql`coalesce(${O.metadata}->'duplicatePayments', '[]'::jsonb)`;
  const added = await db
    .update(O)
    .set({ metadata: sql`coalesce(${O.metadata}, '{}'::jsonb) || jsonb_build_object('duplicatePayments', ${list} || ${JSON.stringify([pi])}::jsonb)` })
    .where(and(eq(O.id, order.id), sql`not (${list} @> ${JSON.stringify([pi])}::jsonb)`))
    .returning({ id: O.id });
  if (!added.length) return; // a repeated delivery of the same duplicate: already flagged
  await sendAdminAlert(
    `Duplicate payment for order ${order.id}`,
    `Order ${order.id} (${order.tier}) was already paid with ${order.stripePaymentIntentId ?? "no payment (100% promotion code)"}, and another payment came in: ${pi} (session ${session.id}, ${((session.amount_total ?? 0) / 100).toFixed(2)} ${session.currency ?? "usd"}).\n\nRefund the duplicate (${pi}) in Stripe. It was never counted as revenue, and its refund is recognised as the duplicate's: the order's own payment, credits and commission stay as they are.\n\nAdmin: ${appUrl}/admin`,
  ).catch((e) => console.error("[dup alert]", e));
}

/** Payment for a delayed method failed: the order is marked so it's never counted, and the owner can follow up. */
export async function onAsyncPaymentFailed(session: Stripe.Checkout.Session) {
  const orderId = session.metadata?.orderId;
  if (!orderId) return;
  const db = await getDb();
  const [o] = await db
    .update(schema.orders)
    .set({ status: "payment_failed" })
    .where(and(eq(schema.orders.id, orderId), inArray(schema.orders.status, ["pending", "processing", "superseded"])))
    .returning();
  if (!o) return;
  const meta = metaOf(o);
  await track("payment_failed", { tier: o.tier }, o.reportId ?? undefined);
  await sendAdminAlert(
    `Delayed payment failed: ${meta.domain ?? meta.agencyDomain ?? o.tier}`,
    `A delayed payment (bank debit) for order ${o.id} (${o.tier}) failed, so nothing was built or charged.\n\nBuyer: ${session.customer_details?.email ?? meta.email ?? "unknown"}\nYou may want to send them a fresh checkout link personally.\n\nAdmin: ${appUrl}/admin`,
  ).catch((e) => console.error("[payment_failed alert]", e));
}

/**
 * Fulfil a paid order exactly once. A lease in metadata stops concurrent deliveries; each step is itself idempotent,
 * so a retry after a crash (lease expired or released) completes whatever is missing.
 */
async function fulfilOrder(orderId: string, ctx: { email: string; session?: Stripe.Checkout.Session }) {
  const db = await getDb();
  const O = schema.orders;
  const leased = await db
    .update(O)
    .set({ metadata: mergeMeta({ fulfilLease: new Date().toISOString() }) })
    .where(
      and(
        eq(O.id, orderId),
        inArray(O.status, ["paid", "partially_refunded"]),
        sql`${O.metadata}->>'fulfilledAt' is null`,
        sql`(${O.metadata}->>'fulfilLease' is null or (${O.metadata}->>'fulfilLease')::timestamptz < now() - interval '3 minutes')`,
      ),
    )
    .returning();
  const order = leased[0];
  if (!order) return; // done already, being done right now, or refunded in full before we got to it
  try {
    if (isAgencyTier(order.tier)) {
      await fulfillAgency(order.id, { email: ctx.email, agencyDomain: metaOf(order).agencyDomain ?? "", customerId: order.customerId ?? undefined });
    } else if (isLicenseId(order.tier)) {
      await deliverLicense(order.id, ctx.email);
    } else if (order.reportId && !metaOf(order).dfyFor) {
      await queuePaidReport(order, ctx.email);
    }
    if (order.tier === "dfy") await startDfy(order, ctx.email);
    // Friend referral: the referrer's free re-run, pending until the friend is past the refund window.
    await rewardReferrer(order.id, ctx.email).catch((e) => console.error("[friend referral]", e));
    // After fulfilment, so an agency's own top-up already carries its agencyId and earns no commission (CODE-12).
    // Licenses never earn commission (terms): they're priced at the margin floor per report, with nothing to give away.
    const [fresh] = await db.select().from(O).where(eq(O.id, order.id));
    if (fresh && !isLicenseId(fresh.tier)) await recordReferral(fresh, ctx.email).catch((e) => console.error("[referral]", e));
    // A partial refund recorded before fulfilment (out-of-order events) had no credits or commission to adjust yet:
    // bring both in line with it now that they exist.
    await syncAgencyCredits(order.id);
    await syncLicense(order.id);
    await syncReferral(order.id).catch((e) => console.error("[referral]", e));
    await db
      .update(O)
      .set({ metadata: sql`(coalesce(${O.metadata}, '{}'::jsonb) - 'fulfilLease') || ${JSON.stringify({ fulfilledAt: new Date().toISOString() })}::jsonb` })
      .where(eq(O.id, order.id));
  } catch (e) {
    // Release the lease so Stripe's retry (we return 500) can finish the job straight away.
    await db
      .update(O)
      .set({ metadata: sql`coalesce(${O.metadata}, '{}'::jsonb) - 'fulfilLease'` })
      .where(eq(O.id, order.id))
      .catch(() => {});
    throw e;
  }
}

/**
 * Queue the report this order paid for, with the tier, questions and competitors of THIS order (CODE-2): a later
 * /api/checkout call for a different tier can't change what a paid session delivers. Only the first paid order for a
 * report queues it; a second one is a duplicate payment and goes to the owner for a refund.
 */
async function queuePaidReport(order: Order, email: string) {
  const db = await getDb();
  const R = schema.reports;
  const [r] = await db.select().from(R).where(eq(R.id, order.reportId!));
  if (!r) return;
  const meta = metaOf(order);
  // The kind this order paid for. A paid re-run (tier "rerun") carries its parent's kind in metadata.kind.
  const kind: "snapshot" | "pro" = meta.kind === "snapshot" || meta.kind === "pro" ? meta.kind : order.tier === "snapshot" ? "snapshot" : "pro";
  if (r.status === "awaiting_payment") {
    // Restore the paid order's questions before the report can be picked up (the resume cron takes queued reports).
    if (meta.prompts?.length) {
      await db.delete(schema.prompts).where(eq(schema.prompts.reportId, r.id));
      await db.insert(schema.prompts).values(meta.prompts.map((x, i) => ({ reportId: r.id, text: x.text, intent: x.intent, position: i, userEdited: true })));
    }
    const claimed = await db
      .update(R)
      .set({ status: "queued", orderId: order.id, kind, ...(email ? { email } : {}), ...(meta.competitors ? { competitors: meta.competitors } : {}) })
      .where(and(eq(R.id, r.id), eq(R.status, "awaiting_payment")))
      .returning({ id: R.id });
    if (claimed.length) {
      await sendGenerating(r.id).catch(() => {});
      await kickoff(r.id);
      return;
    }
  }
  const [now] = await db.select({ orderId: R.orderId, status: R.status }).from(R).where(eq(R.id, r.id));
  if (now?.orderId === order.id) return; // queued by an earlier delivery of this same payment
  await sendAdminAlert(
    `Second payment for one report: ${r.domain}`,
    `Order ${order.id} (${order.tier}, $${(order.amountCents / 100).toFixed(2)}, ${order.stripePaymentIntentId ?? "no payment intent"}) was paid for report ${r.id}, but that report is already ${now?.status ?? r.status} under order ${now?.orderId ?? "none"}.\n\nThe buyer paid twice. Refund this order in Stripe (or deliver what it paid for by hand).\n\nAdmin: ${appUrl}/admin`,
  ).catch((e) => console.error("[dup report alert]", e));
}

/**
 * Record the friend-referral reward for a paid order (idempotent) and email the referrer once. The order is re-read
 * so the reward's grant date is the recorded payment time.
 */
async function rewardReferrer(orderId: string, buyerEmail: string) {
  const db = await getDb();
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!o || !metaOf(o).friendRef) return;
  const res = await recordFriendReward(o, buyerEmail || metaOf(o).email || "");
  if (!res) return;
  await track("friend_reward", { status: res.reward.status }, o.reportId ?? undefined);
  const e = rewardEmail({ capped: res.capped, grantAfter: res.reward.grantAfter, referHref: await referHrefFor(res.referrer.email) });
  await sendMarketing(res.referrer.email, e.subject, e.text).catch((err) => console.error("[friend reward email]", err));
}

/**
 * Orders that are fulfilled without a Stripe payment: local development (dev_unpaid, never counted), a free re-run
 * paid with a friend-referral reward ($0, metadata.rewardId) and a report run with a license credit ($0, test mode,
 * tier license_run, metadata.licenseId). Queues the report exactly as a paid webhook would. A dev_unpaid license
 * purchase issues its license (local development only: production always has Stripe).
 */
export async function fulfilWithoutStripe(orderId: string, email: string) {
  const db = await getDb();
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (order && isLicenseId(order.tier) && order.status === "dev_unpaid") return deliverLicense(order.id, email);
  if (!order?.reportId) return;
  const free =
    order.amountCents === 0 &&
    order.status === "paid" &&
    ((order.tier === "rerun" && !!metaOf(order).rewardId) || (order.tier === LICENSE_RUN_TIER && !!metaOf(order).licenseId && !order.livemode));
  if (order.status !== "dev_unpaid" && !free) return;
  await queuePaidReport(order, email);
  if (order.status === "dev_unpaid") await rewardReferrer(order.id, email).catch((e) => console.error("[friend referral]", e));
}

/** The order tier of a report run with a license credit: $0, livemode false, so never revenue or a ladder sale. */
export const LICENSE_RUN_TIER = "license_run";

/**
 * Issue the license a license order paid for and email its key, each exactly once and safe to retry after a crash:
 * the key is generated once and kept sealed on the order (so a retry issues and emails the SAME key), the license is
 * unique per order, and the email is marked sent (a failed one alerts the owner). The sealed key is deleted once it has
 * been both shown on the success page and emailed (lib/licenses dropSealedWhenDelivered).
 */
async function deliverLicense(orderId: string, email: string) {
  const db = await getDb();
  const O = schema.orders;
  const [order] = await db.select().from(O).where(eq(O.id, orderId));
  if (!order || !isLicenseId(order.tier)) return;
  const meta = metaOf(order);
  let key = openKey(meta.licenseSealed);
  if (!key) {
    key = generateLicenseKey();
    const sealed = sealKey(key);
    if (sealed) {
      // Only one delivery seals a key; a concurrent one adopts it.
      const won = await db
        .update(O)
        .set({ metadata: mergeMeta({ licenseSealed: sealed }) })
        .where(and(eq(O.id, orderId), sql`${O.metadata}->>'licenseSealed' is null`))
        .returning({ id: O.id });
      if (!won.length) {
        const [now] = await db.select().from(O).where(eq(O.id, orderId));
        key = openKey(metaOf(now ?? order).licenseSealed) ?? key;
      }
    }
  }
  let res;
  try {
    res = await issueLicense(order, email || meta.email || "", key);
  } catch (e) {
    if (e instanceof LicenseKeyTaken) {
      // Pick a new key on the retry (Stripe retries on our 500).
      await db.update(O).set({ metadata: sql`coalesce(${O.metadata}, '{}'::jsonb) - 'licenseSealed'` }).where(eq(O.id, orderId));
    }
    throw e;
  }
  if (!res) return;
  const to = email || meta.email || "";
  // The email carries the key: only when this is the key the license was issued with (a fresh issue, or a retry that
  // still has the sealed key and finds the license it created), and only once.
  const keyMatches = res.created || (!!meta.licenseSealed && res.license.keyLast4 === key.slice(-4));
  // A failed send alerts the owner and keeps the sealed key, so it can be resent from /license/admin.
  if (keyMatches && !meta.licenseEmailedAt) await emailLicenseKey(order, to, key);
  else if (!meta.licenseEmailedAt) {
    // The key the license was issued with is gone (no sealed copy left to email): only a replacement key can help.
    await sendAdminAlert(
      `License key could not be emailed: order ${order.id}`,
      `The license for order ${order.id} (${order.tier}, key ending ${res.license.keyLast4}) was issued, but its key was never emailed and no copy is kept. Issue a replacement key from ${appUrl}/license/admin.`,
    ).catch((e) => console.error("[license alert]", e));
  }
  if (res.created) await track("license_issued", { tier: order.tier, livemode: order.livemode });
}

/** Keep a license in line with its order's refunds and disputes (lib/licenses syncLicenseCredits). */
async function syncLicense(orderId: string) {
  const db = await getDb();
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!o || !isLicenseId(o.tier) || !(REVENUE_STATUSES as readonly string[]).includes(o.status)) return;
  await syncLicenseCredits(o, disputeTakesMoney(metaOf(o).dispute?.status));
}

/** Done-for-you orders in these states hold the work for their report (a full refund or a failed payment frees it). */
const DFY_HOLDS = ["paid", "partially_refunded", "disputed", "dev_unpaid"] as const;

/**
 * A Pro -> Done-for-you upgrade claims its Pro order, so one Pro payment is only ever upgraded once, even when two
 * upgrade checkouts for the same report were both paid (Back + Pay again, a second tab, a recovery link): checkout
 * only checks before payment. The claim is ONE conditional UPDATE of the Pro order's row, so two concurrent webhooks
 * serialise on that row and only one wins. Returns the order holding the upgrade (this one, or the one already paid).
 */
async function claimDfyUpgrade(order: Order): Promise<string | null> {
  const proOrderId = metaOf(order).proOrderId;
  if (!proOrderId) return order.id;
  const db = await getDb();
  const O = schema.orders;
  const holder = sql`${O.metadata}->>'dfyOrderId'`;
  const won = await db
    .update(O)
    .set({ metadata: mergeMeta({ dfyOrderId: order.id }) })
    .where(
      and(
        eq(O.id, proOrderId),
        sql`(${holder} is null or ${holder} = ${order.id} or not exists (select 1 from orders h where h.id::text = ${holder} and h.status in (${sql.join(
          DFY_HOLDS.map((x) => sql`${x}`),
          sql`, `,
        )})))`,
      ),
    )
    .returning({ id: O.id });
  if (won.length) return order.id;
  const [pro] = await db.select({ metadata: O.metadata }).from(O).where(eq(O.id, proOrderId));
  if (!pro) return order.id; // the Pro order is gone: nothing to claim against
  return metaOf(pro).dfyOrderId ?? null;
}

async function startDfy(order: Order, email: string) {
  const db = await getDb();
  const O = schema.orders;
  const meta = metaOf(order);
  if (meta.dfyFor) {
    const holder = await claimDfyUpgrade(order);
    if (holder !== order.id) {
      await sendAdminAlert(
        `Second payment for one report: ${meta.domain ?? meta.dfyFor}`,
        `Order ${order.id} (Done-for-you upgrade, $${(order.amountCents / 100).toFixed(2)}, ${order.stripePaymentIntentId ?? "no payment intent"}) was paid for report ${meta.dfyFor}, but that report's Pro payment was already upgraded to Done-for-you by order ${holder ?? "unknown"}.\n\nThe buyer paid twice. Refund this order in Stripe (no work was started for it).\n\nAdmin: ${appUrl}/admin`,
      ).catch((e) => console.error("[dup dfy alert]", e));
      return;
    }
  }
  const due = new Date(Date.now() + 7 * 86400e3).toISOString();
  const set = await db
    .update(O)
    .set({ metadata: mergeMeta({ dfy: { status: "new", dueAt: due } }) })
    .where(and(eq(O.id, order.id), sql`${O.metadata}->'dfy' is null`))
    .returning({ id: O.id });
  if (!set.length) return;
  const upgrade = meta.dfyFor
    ? `\nUpgrade from an existing Pro Report (report ${meta.dfyFor}, Pro payment of $${((meta.creditCents ?? 0) / 100).toFixed(2)} counted). No new run: work from that report (open it from /admin).`
    : "";
  await sendAdminAlert(
    `New done-for-you order${meta.dfyFor ? " (upgrade from Pro)" : ""}: ${meta.domain ?? ""}`,
    `A done-for-you order was paid.\n\nSite: ${meta.domain ?? ""}\nCustomer: ${email}\nAmount: $${(order.amountCents / 100).toFixed(2)}${upgrade}\nDeliver within 7 days (full refund otherwise).\n\nAdmin: ${appUrl}/admin\nPlaybook: marketing/DFY_PLAYBOOK.md in the repo.`,
  ).catch((e) => console.error("[dfy alert]", e));
}

/**
 * Local development without Stripe: a Pro -> Done-for-you upgrade order is marked dev_unpaid (never revenue) and the
 * work is flagged as if it had been paid, so the flow can be tried end to end. Never runs for a real payment.
 */
export async function startDevDfyUpgrade(orderId: string, email: string) {
  const db = await getDb();
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!order || order.status !== "dev_unpaid" || order.tier !== "dfy" || !metaOf(order).dfyFor) return;
  await startDfy(order, email);
}

/**
 * Give a paid pack's credits to the right agency, exactly once, and email a sign-in link.
 * - Top-up from the dashboard: the agency id was taken from the signed-in session at checkout (UX-13).
 * - Otherwise an existing agency is topped up only when the buyer provably belongs to it (same contact email, or an
 *   email at the agency's own domain); anyone else typing an existing agency's website gets a separate account,
 *   never a sign-in link to someone else's (that was an account-takeover hole).
 * The grant and the order's agency_id are written in ONE statement, so a retry can't add the credits twice.
 */
export async function fulfillAgency(orderId: string, args: { email: string; agencyDomain: string; customerId?: string; devMode?: boolean }) {
  const db = await getDb();
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!order || !isAgencyTier(order.tier)) return null;
  const meta = metaOf(order);
  const email = (args.email || meta.email || "").trim();
  const c = packCredits(order.tier);
  const dev = !!args.devMode;
  let agencyId = order.agencyId;
  let granted = false;

  if (!agencyId) {
    let target: typeof schema.agencies.$inferSelect | undefined;
    if (meta.topUpAgencyId) {
      [target] = await db.select().from(schema.agencies).where(eq(schema.agencies.id, meta.topUpAgencyId)).limit(1);
    } else {
      const [existingByDomain] = args.agencyDomain ? await db.select().from(schema.agencies).where(eq(schema.agencies.domain, args.agencyDomain)).limit(1) : [];
      // Top up an existing agency ONLY when the buyer provably belongs to it: the account's own (verified) customer email,
      // or an email at the agency's own domain (the sign-in link goes to that inbox). Never the editable "Contact email".
      const buyer = email.toLowerCase();
      const buyerDomain = buyer.split("@")[1] ?? "";
      const [ownerRow] = existingByDomain?.customerId
        ? await db.select({ email: schema.customers.email }).from(schema.customers).where(eq(schema.customers.id, existingByDomain.customerId))
        : [];
      const ownsIt =
        !!existingByDomain &&
        (ownerRow?.email.toLowerCase() === buyer || buyerDomain === args.agencyDomain || buyerDomain.endsWith(`.${args.agencyDomain}`));
      if (ownsIt) target = existingByDomain;
      else if (existingByDomain) {
        await sendAdminAlert(
          `Agency pack bought for an existing agency's domain: ${args.agencyDomain}`,
          `${email} bought an agency pack for ${args.agencyDomain}, which already has an account (contact ${existingByDomain.contactEmail ?? "unknown"}).\n\nThey were given a NEW separate account, not access to the existing one. If they really are the same agency, merge the credits by hand in the database.\n\nAdmin: ${appUrl}/admin`,
        ).catch((e) => console.error("[agency alert]", e));
      }
    }
    if (target) {
      const res = await db.execute(sql`
        with claimed as (
          update orders set agency_id = ${target.id}, status = case when ${dev} then 'dev_unpaid' else status end
          where id = ${orderId} and agency_id is null returning id
        )
        update agencies set credits_snapshot = credits_snapshot + ${c.snapshot}, credits_pro = credits_pro + ${c.pro}, credits_teaser = credits_teaser + ${c.teaser}
        where id = ${target.id} and exists (select 1 from claimed) returning id`);
      granted = rowsOf(res).length > 0;
    } else {
      const customer = args.customerId ? { id: args.customerId } : await upsertCustomer(email, null, "agency");
      const newId = crypto.randomUUID();
      const res = await db.execute(sql`
        with claimed as (
          update orders set agency_id = ${newId}, status = case when ${dev} then 'dev_unpaid' else status end
          where id = ${orderId} and agency_id is null returning id
        )
        insert into agencies (id, customer_id, agency_name, domain, primary_color, contact_email, credits_snapshot, credits_pro, credits_teaser)
        select ${newId}, ${customer.id}, ${args.agencyDomain.split(".")[0] || "Agency"}, ${args.agencyDomain}, '#111827', ${email}, ${c.snapshot}, ${c.pro}, ${c.teaser}
        where exists (select 1 from claimed) returning id`);
      granted = rowsOf(res).length > 0;
      // Branding from Context.dev can take a while (retries): fill it in after Stripe has its 200.
      if (granted && args.agencyDomain) await background("agency brand", () => brandAgency(newId, args.agencyDomain));
    }
    const [now] = await db.select({ agencyId: schema.orders.agencyId }).from(schema.orders).where(eq(schema.orders.id, orderId));
    agencyId = now?.agencyId ?? null;
  }
  if (!agencyId) return null;
  if (!email) return null;
  const url = await createMagicLink(email, agencyId);
  // Welcome email once (a retry that finds the credits already granted only re-sends it if it never went out).
  if (granted || !meta.welcomeSentAt) {
    await sendAgencyWelcome(email, url, c.snapshot);
    await db.update(schema.orders).set({ metadata: mergeMeta({ welcomeSentAt: new Date().toISOString() }) }).where(eq(schema.orders.id, orderId));
  }
  return url;
}

async function brandAgency(agencyId: string, domain: string) {
  const brand = await brandByDomain(domain);
  if (!brand) return;
  const db = await getDb();
  await db
    .update(schema.agencies)
    .set({ agencyName: brand.name ?? undefined, logoUrl: brandLogo(brand) ?? null, primaryColor: brandPrimaryColor(brand) ?? "#111827" })
    .where(eq(schema.agencies.id, agencyId));
}

/** Free trial: an agency account with 1 white-label Snapshot credit (its AI cost counts as marketing). */
export async function createTrialAgency(email: string, agencyDomain: string) {
  const db = await getDb();
  const customer = await upsertCustomer(email, null, "agency_trial");
  const brand = await brandByDomain(agencyDomain).catch(() => null);
  const [agency] = await db
    .insert(schema.agencies)
    .values({
      customerId: customer.id,
      agencyName: brand?.name ?? agencyDomain.split(".")[0],
      domain: agencyDomain,
      logoUrl: brandLogo(brand) ?? null,
      primaryColor: brandPrimaryColor(brand) ?? "#111827",
      contactEmail: email,
      creditsSnapshot: 1,
      creditsPro: 0,
      creditsTeaser: 5,
    })
    .returning();
  const url = await createMagicLink(email, agency.id);
  await sendAgencyWelcome(email, url, 1);
  return agency;
}

export async function createMagicLink(email: string, agencyId: string) {
  const db = await getDb();
  const token = crypto.randomBytes(24).toString("base64url");
  await db.insert(schema.magicLinks).values({ email: `${email.toLowerCase()}|${agencyId}`, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) });
  return `${appUrl}/agency/login?token=${token}`;
}

/**
 * The order behind a payment. Normally found by its PaymentIntent; if the refund or dispute arrives before the
 * checkout event (Stripe doesn't guarantee order), find it through the Checkout Session's metadata instead. That
 * session may be a second payment for an order that was already paid with ANOTHER payment (a recovery-link copy):
 * such a duplicate was never counted, so its refund or dispute must never touch the order ("duplicate").
 */
async function orderForPayment(s: Stripe | null, piId: string): Promise<Order | "duplicate" | null> {
  const db = await getDb();
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.stripePaymentIntentId, piId)).limit(1);
  if (o) return o;
  if (!s) return null;
  try {
    const list = await s.checkout.sessions.list({ payment_intent: piId, limit: 1 });
    const orderId = list.data[0]?.metadata?.orderId;
    if (!orderId) return null;
    const [byId] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
    if (!byId) return null;
    if ((byId.stripePaymentIntentId && byId.stripePaymentIntentId !== piId) || metaOf(byId).duplicatePayments?.includes(piId)) return "duplicate";
    return byId;
  } catch (e) {
    console.error("[fulfill] order lookup by payment intent failed", e);
    return null;
  }
}

/**
 * Record a refund (Stripe's amount_refunded is cumulative, so repeated or out-of-order events converge on the largest
 * value), then take back unused pack credits and adjust the referral commission to match.
 */
async function applyRefund(orderId: string, amountRefunded: number, chargeAmount: number) {
  const db = await getDb();
  const O = schema.orders;
  const [o] = await db.select().from(O).where(eq(O.id, orderId));
  if (!o) return;
  const refunded = toRevenueCents(amountRefunded, chargeAmount, o.amountCents);
  const total = sql`greatest(${O.refundedCents}, ${refunded})`;
  await db
    .update(O)
    .set({
      refundedCents: total,
      status: sql`case when ${O.status} = 'disputed' then 'disputed' when ${total} >= ${O.amountCents} then 'refunded' when ${total} > 0 then 'partially_refunded' else ${O.status} end`,
    })
    .where(and(eq(O.id, orderId), inArray(O.status, [...REVENUE_STATUSES])));
  await syncAgencyCredits(orderId);
  await syncLicense(orderId);
  await syncReferral(orderId).catch((e) => console.error("[referral]", e));
  await voidFriendRewards(orderId).catch((e) => console.error("[friend referral]", e));
  refreshSlots();
}

export async function onRefund(s: Stripe | null, charge: Stripe.Charge) {
  const piId = piOf(charge);
  if (!piId) return;
  const order = await orderForPayment(s, piId);
  if (order === "duplicate") {
    // The owner refunding a duplicate payment, as the "Duplicate payment" alert asked: it was never counted.
    console.info(`[refund] ${piId} is a duplicate payment that was never counted; order unchanged`);
    return;
  }
  if (!order) return;
  if (!(REVENUE_STATUSES as readonly string[]).includes(order.status)) {
    // Refund delivered before the payment was recorded: keep it; onCheckoutCompleted applies it after claiming.
    const db = await getDb();
    await db
      .update(schema.orders)
      .set({ stripePaymentIntentId: piId, metadata: mergeMeta({ earlyRefund: { amountRefunded: charge.amount_refunded, chargeAmount: charge.amount, pi: piId } }) })
      .where(eq(schema.orders.id, order.id));
    return;
  }
  await applyRefund(order.id, charge.amount_refunded, charge.amount);
}

/**
 * Any charge.dispute.* event. Keeps the latest dispute state on the order (status, disputed amount, Stripe's dispute
 * fees), marks the order disputed while the money is withdrawn, and restores it if we win. Credits are frozen and the
 * commission reversed while a dispute holds the money.
 */
export async function onDispute(s: Stripe | null, dispute: Stripe.Dispute) {
  const piId = piOf(dispute);
  if (!piId) return;
  const order = await orderForPayment(s, piId);
  if (order === "duplicate") {
    // A dispute on a second payment that was never counted: the order and its payment are untouched, but the owner
    // has to answer it in Stripe (and pays its fee).
    await sendAdminAlert(
      `Dispute ${dispute.status} on a duplicate payment ${piId}`,
      `Stripe dispute ${dispute.id} (${((dispute.amount ?? 0) / 100).toFixed(2)}) is on ${piId}, a second payment for an order that was already paid with another payment. That payment was never counted as revenue, so no order was changed. Answer the dispute in Stripe (it was a duplicate charge; refunding it settles it).\n\nAdmin: ${appUrl}/admin`,
    ).catch((e) => console.error("[dispute alert]", e));
    return;
  }
  if (!order) return;
  const db = await getDb();
  const meta = metaOf(order);
  const final = (st?: string) => !!st && FINAL_DISPUTE.includes(st);
  if (!(REVENUE_STATUSES as readonly string[]).includes(order.status)) {
    // Dispute delivered before the payment was recorded: keep the latest state; onCheckoutCompleted replays it after
    // claiming (so a disputed payment isn't fulfilled until the dispute is won).
    if (!([...CLAIMABLE_STATUSES, "payment_failed"] as string[]).includes(order.status)) return;
    const was = meta.earlyDispute;
    if (was?.id === dispute.id && final(was.status) && !final(dispute.status)) return;
    const early: EarlyDispute = { id: dispute.id, status: dispute.status, amount: dispute.amount, pi: piId, fees: ((dispute.balance_transactions ?? []) as { fee?: number | null }[]).map((b) => b.fee ?? 0) };
    await db
      .update(schema.orders)
      .set({ stripePaymentIntentId: piId, metadata: mergeMeta({ earlyDispute: early }) })
      .where(eq(schema.orders.id, order.id));
    return;
  }
  const prev = meta.dispute?.id === dispute.id ? meta.dispute : undefined;
  // Out-of-order events: never let an older "needs_response" overwrite a final outcome.
  const status = prev && final(prev.status) && !final(dispute.status) ? prev.status : dispute.status;
  const bts = (dispute.balance_transactions ?? []) as { fee?: number | null }[];
  const fee = disputeFeeCents(bts);
  const next: DisputeMeta = {
    id: dispute.id,
    status,
    amountCents: toRevenueCents(dispute.amount, order.amountCents + (meta.taxCents ?? 0), order.amountCents),
    feeCents: prev && (prev.bts ?? 0) > bts.length ? prev.feeCents : fee,
    bts: Math.max(bts.length, prev?.bts ?? 0),
  };
  const newStatus = disputeTakesMoney(status) ? "disputed" : order.status === "disputed" ? statusWithoutDispute(order.refundedCents, order.amountCents) : order.status;
  await db
    .update(schema.orders)
    .set({ status: newStatus, metadata: mergeMeta({ dispute: next }) })
    .where(eq(schema.orders.id, order.id));
  await syncAgencyCredits(order.id);
  await syncLicense(order.id);
  await syncReferral(order.id).catch((e) => console.error("[referral]", e));
  await voidFriendRewards(order.id).catch((e) => console.error("[friend referral]", e));
  refreshSlots();
  // A payment disputed before it was recorded was never fulfilled: deliver it once the money is back (dispute won).
  if (meta.earlyDispute && order.status === "disputed" && newStatus !== "disputed") await fulfilOrder(order.id, { email: meta.email ?? "" });
  if (!prev || prev.status !== status) {
    await sendAdminAlert(
      `Dispute ${status}: order ${order.id}`,
      `Stripe dispute ${dispute.id} on order ${order.id} (${order.tier}, $${(order.amountCents / 100).toFixed(2)}) is now "${status}".${
        status === "won" && isAgencyTier(order.tier)
          ? "\n\nFrozen agency credits are NOT given back automatically (some may have been used); restore them by hand if the agency should keep them."
          : status === "won" && isLicenseId(order.tier)
            ? "\n\nThe license was voided while disputed and is NOT reactivated automatically: set licenses.status back to 'active' and its remaining reports by hand if the buyer should keep it."
            : ""
      }\n\nAdmin: ${appUrl}/admin`,
    ).catch((e) => console.error("[dispute alert]", e));
  }
}

/**
 * Take back the unused credits of a refunded or disputed agency pack. Applied as a delta against what was already
 * taken (stored on the order), in one statement with a compare-and-set, so repeated events never take twice.
 * Credits are only ever taken, never handed back automatically (the agency may already have used them).
 */
export async function syncAgencyCredits(orderId: string) {
  const db = await getDb();
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!o || !isAgencyTier(o.tier) || !o.agencyId || !(REVENUE_STATUSES as readonly string[]).includes(o.status)) return;
  const meta = metaOf(o);
  const disputed = o.status === "disputed" && disputeTakesMoney(meta.dispute?.status);
  const zero: PackCredits = { snapshot: 0, pro: 0, teaser: 0 };
  const prev: PackCredits = { ...zero, ...meta.creditsRevoked };
  const target = revokeTarget(packCredits(o.tier), o.amountCents, o.refundedCents, disputed);
  const d = creditDelta(target, prev);
  const take = { snapshot: Math.max(0, d.snapshot), pro: Math.max(0, d.pro), teaser: Math.max(0, d.teaser) };
  if (!take.snapshot && !take.pro && !take.teaser) return;
  const after: PackCredits = { snapshot: prev.snapshot + take.snapshot, pro: prev.pro + take.pro, teaser: prev.teaser + take.teaser };
  await db.execute(sql`
    with c as (
      update orders set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('creditsRevoked', ${JSON.stringify(after)}::jsonb)
      where id = ${o.id} and coalesce(metadata->'creditsRevoked', ${JSON.stringify(zero)}::jsonb) = ${JSON.stringify(prev)}::jsonb
      returning agency_id
    )
    update agencies set
      credits_snapshot = greatest(credits_snapshot - ${take.snapshot}, 0),
      credits_pro = greatest(credits_pro - ${take.pro}, 0),
      credits_teaser = greatest(credits_teaser - ${take.teaser}, 0)
    where id = (select agency_id from c)`);
}

/**
 * Fill in Stripe fees that weren't available when the payment was recorded (the balance transaction can lag), so
 * the profit export uses real fees instead of estimates. A few per call; runs after webhook responses.
 */
export async function backfillStripeFees(s: Stripe, limit = 5) {
  const db = await getDb();
  const O = schema.orders;
  const missing = await db
    .select({ id: O.id, pi: O.stripePaymentIntentId })
    .from(O)
    .where(
      and(
        inArray(O.status, [...REVENUE_STATUSES]),
        isNull(O.stripeFeeCents),
        isNotNull(O.stripePaymentIntentId),
        gt(O.amountCents, 0),
        lt(O.paidAt, new Date(Date.now() - 60_000)),
      ) as SQL,
    )
    .limit(limit);
  for (const m of missing) {
    const fees = await feeInfo(s, m.pi);
    if (fees.stripeFeeCents != null) await db.update(O).set(fees).where(eq(O.id, m.id));
  }
  return missing.length;
}
