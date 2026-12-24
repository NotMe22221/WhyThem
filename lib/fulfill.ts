import "server-only";
import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type Stripe from "stripe";
import { getDb, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { kickoff, track } from "@/lib/reports";
import { sendAdminAlert, sendAgencyWelcome, sendGenerating } from "@/lib/email";
import { TIERS } from "@/lib/pipeline/presets";
import { brandByDomain, brandLogo, brandPrimaryColor } from "@/lib/contextdev";
import { hashToken } from "@/lib/session";
import { recordReferral, reverseReferral } from "@/lib/referrals";
import { refreshSlots } from "@/lib/slots";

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

export async function onCheckoutCompleted(s: Stripe, session: Stripe.Checkout.Session) {
  const db = await getDb();
  const orderId = session.metadata?.orderId;
  if (!orderId) return;
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!order || order.status === "paid") return; // idempotent
  // "no_payment_required" = a 100%-off promotion code (e.g. an internal test). It fulfils, but brings in $0 revenue.
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return;
  const email = session.customer_details?.email ?? (order.metadata as { email?: string })?.email ?? "";
  const customer = email ? await upsertCustomer(email, typeof session.customer === "string" ? session.customer : null) : null;
  const pi = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
  const fees = await feeInfo(s, pi);
  await db
    .update(schema.orders)
    .set({
      status: "paid",
      paidAt: new Date(),
      customerId: customer?.id,
      amountCents: session.amount_total ?? order.amountCents,
      currency: session.currency ?? "usd",
      stripePaymentIntentId: pi,
      livemode: session.livemode,
      ...fees,
    })
    .where(eq(schema.orders.id, order.id));
  await track("order_paid", { tier: order.tier, amount: session.amount_total, livemode: session.livemode }, order.reportId ?? undefined);
  refreshSlots(); // a slot was taken: pages show the new price at once
  const [paidOrder] = await db.select().from(schema.orders).where(eq(schema.orders.id, order.id));
  if (paidOrder) await recordReferral(paidOrder, email).catch((e) => console.error("[referral]", e));

  if (order.tier === "agency3" || order.tier === "agency10" || order.tier === "agency25") {
    await fulfillAgency(order.id, { email, agencyDomain: (order.metadata as { agencyDomain?: string })?.agencyDomain ?? "", customerId: customer?.id });
    return;
  }
  if (order.reportId) {
    await db.update(schema.reports).set({ status: "queued", orderId: order.id, email }).where(eq(schema.reports.id, order.reportId));
    await sendGenerating(order.reportId).catch(() => {});
    await kickoff(order.reportId);
  }
  if (order.tier === "dfy") {
    const meta = (order.metadata ?? {}) as Record<string, unknown>;
    await db.update(schema.orders).set({ metadata: { ...meta, dfy: { status: "new", dueAt: new Date(Date.now() + 7 * 86400e3).toISOString() } } }).where(eq(schema.orders.id, order.id));
    await sendAdminAlert(
      `New done-for-you order: ${meta.domain ?? ""}`,
      `A done-for-you order was paid.\n\nSite: ${meta.domain ?? ""}\nCustomer: ${email}\nAmount: $${((session.amount_total ?? order.amountCents) / 100).toFixed(2)}\nDeliver within 7 days (full refund otherwise).\n\nAdmin: ${appUrl}/admin\nPlaybook: marketing/DFY_PLAYBOOK.md in the repo.`,
    ).catch((e) => console.error("[dfy alert]", e));
  }
}

/** Create the agency with credits + white-label defaults from Context.dev Brand; returns a sign-in URL. */
export async function fulfillAgency(orderId: string, args: { email: string; agencyDomain: string; customerId?: string; devMode?: boolean }) {
  const db = await getDb();
  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId));
  const tier = order?.tier === "agency25" ? "agency25" : order?.tier === "agency3" ? "agency3" : "agency10";
  const credits = TIERS[tier].credits;
  const pro = tier === "agency25" ? 5 : 0;
  // Already have an account (e.g. from the free trial)? Top it up instead of creating a second one, but ONLY when the
  // buyer provably belongs to that agency: the account's own (verified) customer email, or an email at the agency's own
  // domain (the sign-in link goes to that inbox). Not the editable "Contact email": it is unverified free text. Anyone
  // else typing an existing agency's website gets a separate account of their own, never a sign-in link to someone
  // else's (that was an account-takeover hole).
  const [existingByDomain] = args.agencyDomain ? await db.select().from(schema.agencies).where(eq(schema.agencies.domain, args.agencyDomain)).limit(1) : [];
  const buyer = args.email.trim().toLowerCase();
  const buyerDomain = buyer.split("@")[1] ?? "";
  const [owner] = existingByDomain?.customerId
    ? await db.select({ email: schema.customers.email }).from(schema.customers).where(eq(schema.customers.id, existingByDomain.customerId))
    : [];
  const ownsIt =
    !!existingByDomain &&
    (owner?.email.toLowerCase() === buyer || buyerDomain === args.agencyDomain || buyerDomain.endsWith(`.${args.agencyDomain}`));
  const existing = ownsIt ? existingByDomain : undefined;
  if (existingByDomain && !ownsIt) {
    await sendAdminAlert(
      `Agency pack bought for an existing agency's domain: ${args.agencyDomain}`,
      `${args.email} bought an agency pack for ${args.agencyDomain}, which already has an account (contact ${existingByDomain.contactEmail ?? "unknown"}).\n\nThey were given a NEW separate account, not access to the existing one. If they really are the same agency, merge the credits by hand in the database.\n\nAdmin: ${appUrl}/admin`,
    ).catch((e) => console.error("[agency alert]", e));
  }
  if (existing) {
    await db
      .update(schema.agencies)
      .set({ creditsSnapshot: existing.creditsSnapshot + credits, creditsPro: existing.creditsPro + pro, creditsTeaser: existing.creditsTeaser + credits * 2 })
      .where(eq(schema.agencies.id, existing.id));
    await db.update(schema.orders).set({ agencyId: existing.id, ...(args.devMode ? { status: "dev_unpaid" } : {}) }).where(eq(schema.orders.id, orderId));
    const url = await createMagicLink(args.email, existing.id);
    await sendAgencyWelcome(args.email, url, credits);
    return url;
  }
  const customer = args.customerId ? { id: args.customerId } : await upsertCustomer(args.email, null, "agency");
  const brand = args.agencyDomain ? await brandByDomain(args.agencyDomain) : null;
  const [agency] = await db
    .insert(schema.agencies)
    .values({
      customerId: customer.id,
      agencyName: brand?.name ?? args.agencyDomain.split(".")[0],
      domain: args.agencyDomain,
      logoUrl: brandLogo(brand) ?? null,
      primaryColor: brandPrimaryColor(brand) ?? "#111827",
      contactEmail: args.email,
      creditsSnapshot: credits,
      creditsPro: pro,
      creditsTeaser: credits * 2,
    })
    .returning();
  await db.update(schema.orders).set({ agencyId: agency.id, ...(args.devMode ? { status: "dev_unpaid" } : {}) }).where(eq(schema.orders.id, orderId));
  const url = await createMagicLink(args.email, agency.id);
  await sendAgencyWelcome(args.email, url, credits);
  return url;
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

export async function onRefund(charge: Stripe.Charge) {
  const db = await getDb();
  const piId = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
  if (!piId) return;
  const status = charge.amount_refunded >= charge.amount ? "refunded" : "partially_refunded";
  const updated = await db
    .update(schema.orders)
    .set({ status, refundedCents: charge.amount_refunded })
    .where(eq(schema.orders.stripePaymentIntentId, piId))
    .returning({ id: schema.orders.id });
  if (status === "refunded") for (const o of updated) await reverseReferral(o.id).catch((e) => console.error("[referral]", e));
  refreshSlots();
}

export async function onDispute(dispute: Stripe.Dispute) {
  const db = await getDb();
  const piId = typeof dispute.payment_intent === "string" ? dispute.payment_intent : dispute.payment_intent?.id;
  if (piId) await db.update(schema.orders).set({ status: "disputed" }).where(eq(schema.orders.stripePaymentIntentId, piId));
}
