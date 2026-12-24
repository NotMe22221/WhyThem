import { NextRequest, after } from "next/server";
import type Stripe from "stripe";
import { stripe, stripeWebhookSecret } from "@/lib/stripe";
import { backfillStripeFees, onAsyncPaymentFailed, onCheckoutCompleted, onDispute, onRefund } from "@/lib/fulfill";

export const maxDuration = 800;

/**
 * Stripe webhook. Every handler is idempotent and order-independent (Stripe may deliver an event twice, late, or
 * before an earlier one). A handler that throws returns 500 so Stripe retries; slow extras run after the response.
 * Events to enable on the endpoint: see README (checkout.session.*, charge.refunded, charge.dispute.*).
 */
export async function POST(req: NextRequest) {
  const s = stripe();
  const secret = stripeWebhookSecret();
  if (!s || !secret) return new Response("Stripe not configured", { status: 503 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(body, req.headers.get("stripe-signature") ?? "", secret);
  } catch (err) {
    console.error("[stripe] webhook signature check failed: is STRIPE_WEBHOOK_SECRET the signing secret of this endpoint?", (err as Error).message);
    return new Response("Bad signature", { status: 400 });
  }
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await onCheckoutCompleted(s, event.data.object);
        break;
      case "checkout.session.async_payment_failed":
        await onAsyncPaymentFailed(event.data.object);
        break;
      case "charge.refunded":
        await onRefund(s, event.data.object);
        break;
      case "checkout.session.expired":
        // Recovery emails are sent by the hourly nurture job (it polls Stripe), so nothing to do here.
        break;
      case "charge.dispute.created":
      case "charge.dispute.updated":
      case "charge.dispute.closed":
      case "charge.dispute.funds_withdrawn":
      case "charge.dispute.funds_reinstated":
        await onDispute(s, event.data.object);
        break;
    }
  } catch (err) {
    console.error(`[stripe] ${event.type} ${event.id} failed; Stripe will retry`, err);
    return new Response("Handler failed", { status: 500 });
  }
  after(() => backfillStripeFees(s).catch((e) => console.error("[stripe] fee backfill", e)));
  return Response.json({ received: true });
}
