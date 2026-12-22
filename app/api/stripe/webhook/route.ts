import { NextRequest } from "next/server";
import type Stripe from "stripe";
import { env } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { onCheckoutCompleted, onDispute, onRefund } from "@/lib/fulfill";

export const maxDuration = 800;

export async function POST(req: NextRequest) {
  const s = stripe();
  if (!s || !env.STRIPE_WEBHOOK_SECRET) return new Response("Stripe not configured", { status: 503 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(body, req.headers.get("stripe-signature") ?? "", env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await onCheckoutCompleted(s, event.data.object as Stripe.Checkout.Session);
      break;
    case "charge.refunded":
      await onRefund(event.data.object as Stripe.Charge);
      break;
    case "checkout.session.expired":
      // Recovery emails are sent by the hourly nurture job (it polls Stripe), so nothing to do here.
      break;
    case "charge.dispute.created":
      await onDispute(event.data.object as Stripe.Dispute);
      break;
  }
  return Response.json({ received: true });
}
