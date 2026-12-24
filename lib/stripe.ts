import "server-only";
import Stripe from "stripe";
import { env, has } from "@/lib/env";
import { GUARANTEE } from "@/lib/guarantee";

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
export function describeStripeError(err: unknown): { type: string; message: string; detail?: string } {
  const e = err as { type?: string; code?: string; message?: string; statusCode?: number; param?: string };
  const type = e?.type ?? "UnknownError";
  // Stripe's own reason (never contains a key; scrubbed anyway) so the owner can see what to fix.
  const detail = e?.message ? `${e.message.replace(/(sk|rk|pk)_(live|test)_\w+/g, "$1_$2_…")}${e.param ? ` [param: ${e.param}]` : ""}` : undefined;
  console.error("[stripe] API call failed", { type, code: e?.code, status: e?.statusCode, message: e?.message, keyProblem: stripeKeyProblem() });
  if (type === "StripeAuthenticationError") return { type, detail, message: "Payments are temporarily unavailable (the payment key was rejected). Please try again shortly or email us." };
  if (type === "StripePermissionError") return { type, detail, message: "Payments are temporarily unavailable (the payment key lacks permission to create checkouts). Please try again shortly or email us." };
  if (type === "StripeConnectionError" || type === "StripeAPIError") return { type, detail, message: "Couldn't reach the payment provider. Please try again in a moment." };
  return { type, detail, message: "Couldn't open the payment page. Please try again, or email us and we'll sort it out." };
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
      // A tax code is required when Stripe Managed Payments is on (Stripe as merchant of record), harmless otherwise.
      product_data: { name, tax_code: env.STRIPE_TAX_CODE.trim(), ...(description ? { description } : {}) },
    },
  };
}

/**
 * Create a Checkout session; if Stripe rejects one of the optional extras (recovery links, custom text,
 * customer creation, expiry) on this account, retry once with just the essentials so buyers can still pay.
 */
export async function createCheckout(s: Stripe, params: Stripe.Checkout.SessionCreateParams) {
  try {
    return await s.checkout.sessions.create(params);
  } catch (err) {
    if ((err as { type?: string })?.type !== "StripeInvalidRequestError") throw err;
    console.error("[stripe] checkout rejected, retrying without optional settings:", (err as Error).message);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { after_expiration, custom_text, customer_creation, expires_at, payment_intent_data, allow_promotion_codes, ...essentials } = params;
    return await s.checkout.sessions.create(essentials);
  }
}

/** Shared Checkout settings: 2h expiry + Stripe's recovery link (emailed only to people who opted in), guarantee on the pay page. */
export const sessionExtras = (terms: string = GUARANTEE.long) => ({
  expires_at: Math.floor(Date.now() / 1000) + 2 * 3600,
  after_expiration: { recovery: { enabled: true, allow_promotion_codes: true } },
  custom_text: { submit: { message: `${terms} One-time payment, no subscription.` } },
});
