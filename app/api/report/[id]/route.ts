import { NextRequest } from "next/server";
import { getReport, kickoff, tokenOk } from "@/lib/reports";

export const maxDuration = 800;

/** Status/progress for the live progress UI. Also self-heals a stalled run. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/report/[id]">) {
  const { id } = await ctx.params;
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, req.nextUrl.searchParams.get("t"))) return Response.json({ error: "Not found" }, { status: 404 });
  const stalled =
    ["queued", "site_analysis", "prompting", "running_engines", "extracting", "scoring", "recommending"].includes(r.status) &&
    (!r.lockedUntil || new Date(r.lockedUntil) < new Date()) &&
    r.attempts < 4;
  if (stalled) await kickoff(r.id);
  return Response.json(
    { status: r.status, progress: r.progress, error: r.status === "failed" ? "Something went wrong — we've been notified and will re-run it." : null },
    { headers: { "x-whythem-version": (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7) } },
  );
}
