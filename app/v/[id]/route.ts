import { after, type NextRequest } from "next/server";
import { getReport, rateLimit, tokenOk } from "@/lib/reports";
import { getAgencySession } from "@/lib/session";
import { clientIp, isBotRequest, notifyAgencyOfView, recordView } from "@/lib/report-views";

/** More than this many counted views of one report in an hour is a script, not a client: stop counting (still redirect). */
const VIEWS_PER_HOUR = 120;

const PRIVATE = { "cache-control": "private, no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" };

/**
 * Tracked client link from the agency dashboard: /v/<reportId>?s=<shareToken>. Checks the read-only token, records a
 * client view (people only: see lib/report-views.ts) and redirects (302) to the report, /r/<id>?s= or /t/<id>?s= for a
 * quick check. The agency's own clicks (signed in to the dashboard) never count.
 */
async function handle(req: NextRequest, ctx: RouteContext<"/v/[id]">) {
  const { id } = await ctx.params;
  const s = req.nextUrl.searchParams.get("s");
  const r = await getReport(id).catch(() => null);
  if (!r || !tokenOk(r.shareToken, s)) return new Response("Not found", { status: 404, headers: PRIVATE });

  const path = `/${r.kind === "teaser" ? "t" : "r"}/${r.id}?s=${encodeURIComponent(s!)}`;
  const target = new URL(path, req.nextUrl.origin).toString();

  if (r.agencyId && r.status === "complete") {
    try {
      const ua = req.headers.get("user-agent");
      const person = !isBotRequest(req.method, ua);
      const own = person && (await getAgencySession().catch(() => null)) === r.agencyId;
      if (person && !own && (await rateLimit(`view:${r.id}`, VIEWS_PER_HOUR, 3600e3))) {
        const res = await recordView(r, { method: req.method, ua, ip: clientIp(req.headers) });
        if (res.recorded) {
          // The email goes out after the redirect, so the client never waits for it. Every recorded view asks: the
          // notice's own claim sends it once per report, and a view whose email couldn't go out leaves it for the next.
          after(() => notifyAgencyOfView(r));
        }
      }
    } catch (e) {
      // Counting a view must never stop the client from reaching the report.
      console.error("[views] record failed", e);
    }
  }
  return new Response(null, { status: 302, headers: { ...PRIVATE, location: target } });
}

export const GET = handle;
/** Link checkers send HEAD: redirect them the same way, but never count it. */
export const HEAD = handle;
