import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, has, isProd } from "@/lib/env";
import { liveSlots, recentSlots } from "@/lib/slots";
import { honouredPriceCents } from "@/lib/money";
import { shownPriceCents } from "@/lib/price-token";
import { createCheckout, describeStripeError, lineItem, sessionExtras, stripe } from "@/lib/stripe";
import { LICENSES, PRESETS, type LicenseId } from "@/lib/pipeline/presets";
import { licenseQuote } from "@/lib/license-pricing";
import { LICENSE_COPY } from "@/lib/offer-copy";
import { dollars } from "@/lib/ladder";
import { track } from "@/lib/reports";
import { LICENSE_ERRORS, adoptStaleRedemption, claimCreditFor, dropRedemption, licenseByKey, licenseRateOk, newRevealToken, normalizeLicenseKey, restoreCredit } from "@/lib/licenses";
import { LICENSE_RUN_TIER, fulfilWithoutStripe } from "@/lib/fulfill";

/**
 * POST /api/checkout { tier: lic_pro5 | lic_pro20 | lic_snap10, email, priceToken? }: buy a report-credit license.
 * Priced from the live early-buyer ladder (the tier's price this page showed is honoured for PRICE_GRACE_MS, exactly as
 * for single reports), and never discounted: no promotion codes, no friend discount, no price hold, no agency referral
 * commission. The key is created
 * by the webhook (lib/fulfill deliverLicense), emailed, and revealed once on /license/new.
 */
export async function licenseCheckout(body: { tier: LicenseId; email: string; priceToken?: string }) {
  const db = await getDb();
  const product = LICENSES[body.tier];
  const [slots, recent] = await Promise.all([liveSlots(), recentSlots()]);
  const tierCents = honouredPriceCents(shownPriceCents(body.priceToken, product.tier), recent[product.tier].priceCents, slots[product.tier].priceCents);
  const q = licenseQuote(body.tier, { snapshot: tierCents, pro: tierCents });
  const reveal = newRevealToken();
  const email = body.email.trim();
  const [order] = await db
    .insert(schema.orders)
    .values({
      tier: body.tier,
      amountCents: q.priceCents,
      addons: [],
      metadata: {
        email,
        consent: false,
        listCents: q.priceCents,
        // The tier's price it was priced from (for the record: price = multiple x this, or the margin floor).
        tierPriceCents: tierCents,
        perReportCents: q.perReportCents,
        licenseRevealHash: reveal.hash,
        // No agency referral `ref`: licenses earn no commission (terms), so the per-report floor holds on what we keep.
      },
    })
    .returning();

  const success = `${appUrl}/license/new?o=${order.id}&rt=${reveal.token}`;
  const s = stripe();
  if (!s) {
    if (isProd || has.stripe) return Response.json({ error: "Payments are not configured." }, { status: 503 });
    // Local development without Stripe: issue the license now (order stays dev_unpaid: never revenue, never a sale).
    await db.update(schema.orders).set({ status: "dev_unpaid" }).where(eq(schema.orders.id, order.id));
    await fulfilWithoutStripe(order.id, email);
    return Response.json({ url: success });
  }
  const what = product.tier === "pro" ? "Pro Reports" : "Snapshots";
  let session;
  try {
    const extras = sessionExtras(LICENSE_COPY.guarantee);
    session = await createCheckout(s, {
      mode: "payment",
      line_items: [
        lineItem(
          product.name,
          q.priceCents,
          `${product.reports} ${what} at ${dollars(q.perReportCents)} each, with a license key that never expires while WhyThem operates. Use it on any website. Not discountable. One-time payment, no subscription.`,
        ),
      ],
      customer_email: email,
      customer_creation: "always",
      // Licenses are never discounted: no promotion codes here or on the recovery link.
      allow_promotion_codes: false,
      metadata: { orderId: order.id, tier: body.tier },
      payment_intent_data: { metadata: { orderId: order.id, tier: body.tier } },
      ...extras,
      after_expiration: { recovery: { enabled: true, allow_promotion_codes: false } },
      success_url: success,
      cancel_url: `${appUrl}/checkout?tier=${body.tier}`,
    });
  } catch (err) {
    const e = describeStripeError(err);
    return Response.json({ error: e.message, code: e.type, detail: e.detail }, { status: 502 });
  }
  await db.update(schema.orders).set({ stripeCheckoutSessionId: session.id }).where(eq(schema.orders.id, order.id));
  await track("checkout_started", { tier: body.tier });
  return Response.json({ url: session.url });
}

type Report = typeof schema.reports.$inferSelect;
type RunInput = {
  key: string;
  email: string;
  consent?: boolean;
  prompts: { text: string; intent: string }[];
  competitors: { key: string; name: string; domain: string }[];
};

/**
 * Run the report on this checkout with one license credit instead of a payment. The credit is spent and the
 * redemption recorded in ONE statement (lib/licenses claimCreditFor: one credit per report, even with parallel clicks),
 * BEFORE the report is touched; the report is then only changed while it is still waiting for payment, and a $0
 * test-mode order (tier license_run: never revenue, never a ladder sale) queues it exactly like a paid one. On any
 * failure after the claim the credit is given back (finally). If the request dies outright (a timeout), the next try
 * for the same report takes over its redemption instead of spending a second credit (adoptStaleRedemption).
 */
export async function runWithLicense(r: Report, input: RunInput, ip: string): Promise<Response> {
  const key = normalizeLicenseKey(input.key);
  if (!key) return Response.json({ error: LICENSE_ERRORS.invalid, code: "license_invalid" }, { status: 400 });
  if (!(await licenseRateOk(ip, key))) return Response.json({ error: LICENSE_ERRORS.limited, code: "rate_limited" }, { status: 429 });
  const lic = await licenseByKey(key);
  if (!lic) return Response.json({ error: LICENSE_ERRORS.unknown, code: "license_unknown" }, { status: 404 });
  if (lic.status !== "active") return Response.json({ error: LICENSE_ERRORS.void, code: "license_void" }, { status: 409 });

  const db = await getDb();
  const R = schema.reports;
  const LR = schema.licenseRedemptions;
  // The license decides the report: a Pro license runs a Pro Report (with its included re-run), a Snapshot one a Snapshot.
  const kind = lic.tier === "snapshot" ? "snapshot" : "pro";
  const prompts = input.prompts.slice(0, PRESETS[kind].promptCount).map((x, i) => ({ reportId: r.id, text: x.text.trim(), intent: x.intent, position: i, userEdited: true }));
  const done = Response.json({ url: `${appUrl}/r/${r.id}?t=${r.accessToken}`, license: true });

  // This report already has a credit: another tab or click is running it (send this one to it, spending nothing), or
  // an earlier try died before the report started (take its credit over, once).
  const [already] = await db.select({ licenseId: LR.licenseId }).from(LR).where(eq(LR.reportId, r.id));
  let claimed: { id: string; tier: string; remaining: number } | null = null;
  if (already) {
    if (already.licenseId !== lic.id || !(await adoptStaleRedemption(lic.id, r.id))) return done;
    claimed = { id: lic.id, tier: lic.tier, remaining: lic.remaining };
  } else {
    if (lic.remaining <= 0) return Response.json({ error: LICENSE_ERRORS.used, code: "license_used" }, { status: 409 });
    const c = await claimCreditFor(key, r.id, input.email);
    if (c === "already") return done;
    if (!c) return Response.json({ error: LICENSE_ERRORS.used, code: "license_used" }, { status: 409 });
    claimed = c;
  }

  let orderId: string | null = null;
  let started = false;
  let notWaiting = false;
  try {
    // Only a report still waiting for payment is changed: never one another tab has already queued or paid for.
    const moved = await db
      .update(R)
      .set({ kind, email: input.email, competitors: input.competitors, status: "awaiting_payment" })
      .where(and(eq(R.id, r.id), inArray(R.status, ["draft", "awaiting_payment"]), isNull(R.orderId)))
      .returning({ id: R.id });
    if (!moved.length) {
      notWaiting = true;
      return done;
    }
    await db.delete(schema.prompts).where(eq(schema.prompts.reportId, r.id));
    await db.insert(schema.prompts).values(prompts);
    const [order] = await db
      .insert(schema.orders)
      .values({
        tier: LICENSE_RUN_TIER,
        reportId: r.id,
        amountCents: 0,
        status: "paid",
        paidAt: new Date(),
        livemode: false,
        addons: [],
        metadata: {
          email: input.email,
          domain: r.domain,
          consent: !!input.consent,
          kind,
          licenseId: claimed.id,
          listCents: 0,
          prompts: prompts.map((x) => ({ text: x.text, intent: x.intent })),
          competitors: input.competitors,
        },
      })
      .returning();
    orderId = order.id;
    try {
      await fulfilWithoutStripe(order.id, input.email);
    } catch (e) {
      console.error("[license] run failed", e);
    }
    // Queued under this order = the credit paid for it (even if starting the run threw: the resume job picks it up).
    const [now] = await db.select({ orderId: R.orderId }).from(R).where(eq(R.id, r.id));
    started = now?.orderId === orderId;
  } catch (e) {
    console.error("[license] run failed", e);
  } finally {
    if (!started) {
      // Give the credit back: the report didn't start (or was already started some other way).
      if (orderId) await db.update(schema.orders).set({ status: "license_failed" }).where(eq(schema.orders.id, orderId)).catch(() => {});
      await dropRedemption(claimed.id, r.id).catch((e) => console.error("[license] drop redemption", e));
      await restoreCredit(claimed.id).catch((e) => console.error("[license] restore credit", e));
    }
  }
  if (started) {
    await track("license_redeemed", { tier: claimed.tier, remaining: claimed.remaining }, r.id);
    return done;
  }
  if (notWaiting) return done;
  return Response.json({ error: LICENSE_ERRORS.failed, code: "license_failed" }, { status: 500 });
}
