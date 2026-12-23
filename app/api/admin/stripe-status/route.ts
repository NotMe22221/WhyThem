import { isAdmin } from "@/lib/session";
import { appUrl } from "@/lib/env";
import { describeStripeError, stripe, stripeKeyProblem, stripeSecretKey, stripeWebhookSecret } from "@/lib/stripe";

/**
 * Admin-only Stripe health check: open /api/admin/stripe-status after signing in at /admin.
 * Never returns key values, only what kind of key is set and whether Stripe accepts it.
 */
export async function GET() {
  if (!(await isAdmin())) return new Response("Not found", { status: 404 });
  const key = stripeSecretKey();
  const whsec = stripeWebhookSecret();
  const out: Record<string, unknown> = {
    secretKey: key ? `${key.slice(0, 8)}… (${key.length} chars)` : "missing",
    mode: key?.includes("_live_") ? "live" : key?.includes("_test_") ? "test" : "unknown",
    keyProblem: stripeKeyProblem(),
    webhookSecret: whsec ? (whsec.startsWith("whsec_") ? "set" : "set, but it does not start with whsec_ (wrong value?)") : "missing (paid orders will not start their reports)",
    expectedWebhookUrl: `${appUrl}/api/stripe/webhook`,
  };
  const s = stripe();
  if (s) {
    try {
      await s.checkout.sessions.list({ limit: 1 });
      out.canCreateCheckouts = true;
    } catch (err) {
      out.canCreateCheckouts = false;
      out.stripeError = describeStripeError(err).type;
      out.stripeMessage = (err as Error).message?.replace(/(sk|rk)_(live|test)_\w+/g, "$1_$2_…");
    }
    try {
      const acct = await s.accounts.retrieveCurrent();
      out.account = { chargesEnabled: acct.charges_enabled, payoutsEnabled: acct.payouts_enabled, detailsSubmitted: acct.details_submitted, country: acct.country };
    } catch {
      out.account = "could not read account (restricted key?)";
    }
    try {
      const hooks = await s.webhookEndpoints.list({ limit: 20 });
      out.webhookEndpoints = hooks.data.map((h) => ({ url: h.url, status: h.status, events: h.enabled_events }));
    } catch {
      out.webhookEndpoints = "could not list (restricted key?)";
    }
  }
  return Response.json(out, { headers: { "cache-control": "no-store" } });
}
