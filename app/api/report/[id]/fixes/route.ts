import { NextRequest } from "next/server";
import { getReport, rateLimit, reportAccess } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { answerStats } from "@/lib/report-stats";
import { headlineNumbers } from "@/lib/report-numbers";
import { fixesFilename, fixesMarkdown, hasFixPrompts } from "@/lib/fix-prompt";

/** Downloads per report per hour: plenty for a person and their team, not for a loop. */
const MD_PER_HOUR = 60;

/**
 * "Download fixes (.md)": every fix of a paid report (Snapshot or Pro) with its numbers, steps, drafted copy and
 * AI-agent prompt. Same access as the PDF: the owner link (?t=) or the read-only share link (?s=). Free checks: 404.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/report/[id]/fixes">) {
  const { id } = await ctx.params;
  const r = await getReport(id);
  if (!r || !reportAccess(r, req.nextUrl.searchParams.get("t"), req.nextUrl.searchParams.get("s")) || r.status !== "complete" || !r.metrics || !hasFixPrompts(r.kind)) {
    return new Response("Not found", { status: 404 });
  }
  if (!(await rateLimit(`fixes-md:${id}`, MD_PER_HOUR, 3600e3))) {
    return new Response("Too many downloads of this report in the last hour. Please try again later.", { status: 429, headers: { "retry-after": "3600" } });
  }
  const view = toView(r);
  // Same headline numbers as the report page (exact leader rate from the stored answers when they can be read).
  const stats = await answerStats({ id: r.id, completedAt: r.completedAt, metrics: view.metrics });
  const md = fixesMarkdown(view, headlineNumbers(view.metrics, stats));
  return new Response(md, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${fixesFilename(view)}"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
