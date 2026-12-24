import { NextRequest } from "next/server";
import { getReport, tokenOk } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { toCsv } from "@/lib/plan";
import { planTasks } from "@/lib/plan-free";

export async function GET(req: NextRequest, ctx: RouteContext<"/p/[id]/tasks.csv">) {
  const { id } = await ctx.params;
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, req.nextUrl.searchParams.get("t")) || r.status !== "complete" || !r.metrics) return new Response("Not found", { status: 404 });
  const v = toView(r);
  return new Response("\uFEFF" + toCsv(planTasks(v), v.planState), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${v.domain}-ai-visibility-plan.csv"` },
  });
}
