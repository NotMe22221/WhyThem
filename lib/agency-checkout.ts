import "server-only";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, isProd } from "@/lib/env";
import { track } from "@/lib/reports";
import { TIERS } from "@/lib/pipeline/presets";
import { createCheckout, describeStripeError, lineItem, sessionExtras, stripe } from "@/lib/stripe";
import { fulfillAgency } from "@/lib/fulfill";
import { GUARANTEE } from "@/lib/guarantee";
import type { AgencyTier } from "@/lib/money";

export type AgencyCheckoutResult = { url: string } | { error: string; status: number; code?: string; detail?: string };

/**
 * Start a Stripe Checkout for an agency pack. Two callers:
 * - /agencies (new or returning agency): email + typed website; fulfillAgency decides whose account it tops up.
 * - the signed-in dashboard (top-up): `topUpAgencyId` comes from the session cookie, never from anything typed, so
 *   the credits land on exactly that agency.
 */
export async function startAgencyCheckout(args: { tier: AgencyTier; email: string; agencyDomain: string; consent?: boolean; topUpAgencyId?: string; ref?: string }): Promise<AgencyCheckoutResult> {
  const db = await getDb();
  const tier = TIERS[args.tier];
  const topUp = !!args.topUpAgencyId;
  const [order] = await db
    .insert(schema.orders)
    .values({
      tier: args.tier,
      amountCents: tier.priceCents,
      metadata: {
        email: args.email,
        agencyDomain: args.agencyDomain,
        consent: !!args.consent,
        listCents: tier.priceCents,
        ...(topUp ? { topUpAgencyId: args.topUpAgencyId } : {}),
        ...(args.ref ? { ref: args.ref } : {}),
      },
    })
    .returning();
  const s = stripe();
  if (!s) {
    if (isProd) return { error: "Payments are not configured.", status: 503 };
    // Local development without Stripe: grant at once (the order is marked dev_unpaid and never counted).
    const url = await fulfillAgency(order.id, { email: args.email, agencyDomain: args.agencyDomain, devMode: true });
    return { url: topUp ? `${appUrl}/agency?topup=1` : (url ?? `${appUrl}/agency`) };
  }
  let session;
  try {
    session = await createCheckout(s, {
      mode: "payment",
      line_items: [lineItem(`WhyThem ${tier.name}`, tier.priceCents, `${tier.credits} white-label AI visibility reports. No subscription.`)],
      customer_email: args.email,
      customer_creation: "always",
      allow_promotion_codes: true,
      metadata: { orderId: order.id, tier: args.tier },
      // Lets refunds and disputes find the order even if they arrive before checkout.session.completed.
      payment_intent_data: { metadata: { orderId: order.id } },
      ...sessionExtras(GUARANTEE.agency),
      success_url: topUp ? `${appUrl}/agency?topup=1` : `${appUrl}/agency/welcome?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: topUp ? `${appUrl}/agency` : `${appUrl}/agencies`,
    });
  } catch (err) {
    const e = describeStripeError(err);
    // The order stays "pending" (never paid, never counted).
    return { error: e.message, code: e.type, detail: e.detail, status: 502 };
  }
  await db.update(schema.orders).set({ stripeCheckoutSessionId: session.id }).where(eq(schema.orders.id, order.id));
  await track("checkout_started", { tier: args.tier, topUp });
  if (!session.url) return { error: "Couldn't open the payment page. Please try again.", status: 502 };
  return { url: session.url };
}
