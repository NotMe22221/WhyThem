import { NextRequest } from "next/server";
import { env, isProd } from "@/lib/env";
import { resumeStalled, retryPendingFixKits } from "@/lib/pipeline/runner";
import { reconcilePendingOrders } from "@/lib/reconcile";

export const maxDuration = 800;

/** Called by a Vercel Schedule every few minutes: resumes queued/stalled reports, then retries Pro fix kits still pending. */
export async function GET(req: NextRequest) {
  // Public path target: require the secret in production (Vercel sends it automatically).
  if ((isProd && !env.CRON_SECRET) || (env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${env.CRON_SECRET}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Paid orders whose Stripe webhook never arrived: fulfil them before resuming reports, so they get built this run.
  const reconciled = await reconcilePendingOrders(15);
  const n = await resumeStalled(3);
  const fixkits = await retryPendingFixKits(2);
  return Response.json({ reconciled, resumed: n, fixkitRetries: fixkits });
}
