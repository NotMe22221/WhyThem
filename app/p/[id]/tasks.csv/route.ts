import { NextRequest } from "next/server";
import { toCsv } from "@/lib/plan";
import { loadPlan } from "../load";

/** The plan as a CSV for Notion, Trello and Asana. Owner (?t=) or team link (?s=). */
export async function GET(req: NextRequest, ctx: RouteContext<"/p/[id]/tasks.csv">) {
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  const p = await loadPlan(id, sp.get("t"), sp.get("s"), { forExport: true });
  if (!p) return new Response("Not found", { status: 404 });
  return new Response("\uFEFF" + toCsv(p.tasks.filter((x) => !x.locked), p.state, p.teamUrl), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${p.v.domain}-ai-visibility-plan.csv"`, "cache-control": "private, no-store" },
  });
}
