import "server-only";
import Stripe from "stripe";
import { env, has } from "@/lib/env";

let client: Stripe | null = null;
export function stripe(): Stripe | null {
  if (!has.stripe) return null;
  if (!client) client = new Stripe(env.STRIPE_SECRET_KEY!);
  return client;
}

/**
 * We use inline price_data so no dashboard setup is needed. Prices are the single source
 * of truth in lib/pipeline/presets.ts (TIERS). Stripe still shows a proper product name.
 */
export function lineItem(name: string, amountCents: number, description?: string): Stripe.Checkout.SessionCreateParams.LineItem {
  return {
    quantity: 1,
    price_data: {
      currency: "usd",
      unit_amount: amountCents,
      product_data: { name, ...(description ? { description } : {}) },
    },
  };
}
