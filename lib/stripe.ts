import "server-only";
import Stripe from "stripe";
import { env, has } from "@/lib/env";

/** Keys pasted into a dashboard often carry stray whitespace or quotes; Stripe then rejects every call. */
const clean = (v: string | undefined) => v?.trim().replace(/^["']|["']$/g, "").trim() || undefined;
export const stripeSecretKey = () => clean(env.STRIPE_SECRET_KEY);
export const stripeWebhookSecret = () => clean(env.STRIPE_WEBHOOK_SECRET);

/** Obvious mix-ups we can name without calling Stripe (e.g. the publishable key pasted as the secret key). */
export function stripeKeyProblem(): string | null {
  const k = stripeSecretKey();
  if (!k) return "STRIPE_SECRET_KEY is empty";
  if (k.startsWith("pk_")) return "STRIPE_SECRET_KEY holds a publishable key (pk_...); it must be the secret key (sk_live_... or rk_live_...)";
  if (k.startsWith("whsec_")) return "STRIPE_SECRET_KEY holds the webhook signing secret (whsec_...); it must be the secret key (sk_live_...)";
  if (!/^(sk|rk)_(live|test)_/.test(k)) return "STRIPE_SECRET_KEY does not look like a Stripe secret key (sk_live_...)";
  return null;
}

let client: Stripe | null = null;
let clientKey: string | undefined;
export function stripe(): Stripe | null {
  if (!has.stripe) return null;
  const key = stripeSecretKey();
  if (!key) return null;
  if (!client || clientKey !== key) {
    client = new Stripe(key);
    clientKey = key;
  }
  return client;
}

/** A short, safe explanation of a Stripe API failure (logged in full on the server). */
export function describeStripeError(err: unknown): { type: string; message: string } {
  const e = err as { type?: string; code?: string; message?: string; statusCode?: number };
  const type = e?.type ?? "UnknownError";
  console.error("[stripe] API call failed", { type, code: e?.code, status: e?.statusCode, message: e?.message, keyProblem: stripeKeyProblem() });
  if (type === "StripeAuthenticationError") return { type, message: "Payments are temporarily unavailable (the payment key was rejected). Please try again shortly or email us." };
  if (type === "StripePermissionError") return { type, message: "Payments are temporarily unavailable (the payment key lacks permission to create checkouts). Please try again shortly or email us." };
  if (type === "StripeConnectionError" || type === "StripeAPIError") return { type, message: "Couldn't reach the payment provider. Please try again in a moment." };
  return { type, message: "Couldn't open the payment page. Please try again, or email us and we'll sort it out." };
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
