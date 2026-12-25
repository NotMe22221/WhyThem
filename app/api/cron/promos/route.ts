import { NextRequest } from "next/server";
import { env, isProd } from "@/lib/env";
import { activatePromos } from "@/lib/promos";
import { refreshSlots } from "@/lib/slots";

/**
 * Hourly on the hour: switches on dated promo codes (the Product Hunt launch code) at their start, so a code created
 * ahead of time can't be used early and works from the minute the site starts showing it (HUNTED starts at 08:01 UTC;
 * a run up to ACTIVATE_EARLY_MS early switches it on, so the 08:00 run does). Then refreshes the cached pages, which
 * show the deal only once Stripe has the code switched on.
 */
export async function GET(req: NextRequest) {
  if ((isProd && !env.CRON_SECRET) || (env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${env.CRON_SECRET}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const r = await activatePromos();
  if (r.changed) refreshSlots();
  return Response.json(r);
}
