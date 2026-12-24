import { NextRequest } from "next/server";
import { getReport, tokenOk } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { toIcs } from "@/lib/plan";
import { planTasks } from "@/lib/plan-free";
import { appUrl } from "@/lib/env";

export async function GET(req: NextRequest, ctx: RouteContext<"/p/[id]/calendar.ics">) {
  const { id } = await ctx.params;
  const t = req.nextUrl.searchParams.get("t");
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, t) || r.status !== "complete" || !r.metrics) return new Response("Not found", { status: 404 });
  const v = toView(r);
  const ics = toIcs(planTasks(v), v.metrics.site.brandName, `${appUrl}/p/${id}?t=${t}`);
  return new Response(ics, {
    headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${v.domain}-ai-visibility-plan.ics"` },
  });
}
