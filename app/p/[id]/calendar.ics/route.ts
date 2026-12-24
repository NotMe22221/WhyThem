import { NextRequest } from "next/server";
import { toIcs } from "@/lib/plan";
import { loadPlan } from "../load";

/** The plan as calendar events. Owner (?t=) or team link (?s=); either way the events link to the team link. */
export async function GET(req: NextRequest, ctx: RouteContext<"/p/[id]/calendar.ics">) {
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const p = await loadPlan(id, sp.get("t"), sp.get("s"), { forExport: true });
  if (!p) return new Response("Not found", { status: 404 });
  const ics = toIcs(
    p.tasks.filter((x) => !x.locked),
    p.v.metrics.site.brandName,
    p.teamUrl,
  );
  return new Response(ics, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${p.v.domain}-ai-visibility-plan.ics"`, "cache-control": "private, no-store" },
  });
}
