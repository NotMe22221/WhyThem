import { NextRequest } from "next/server";
import { env, isProd } from "@/lib/env";
import { runNurture } from "@/lib/nurture";

export const maxDuration = 300;

/** Hourly: opt-in follow-ups, abandoned-checkout recovery, buyer upgrade/feedback emails. */
export async function GET(req: NextRequest) {
  if ((isProd && !env.CRON_SECRET) || (env.CRON_SECRET && req.headers.get("authorization") !== `Bearer ${env.CRON_SECRET}`)) {
    return new Response("Unauthorized", { status: 401 });
  }
  // Local testing only: ?now=<ISO date> runs the sequence as if it were that time.
  const at = !isProd ? req.nextUrl.searchParams.get("now") : null;
  return Response.json(await runNurture(at ? Date.parse(at) : Date.now()));
}
