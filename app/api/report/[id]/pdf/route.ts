import { NextRequest } from "next/server";
import { getReport, tokenOk } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { appUrl } from "@/lib/env";
import { fetchPdfImage, renderReportPdf } from "@/lib/pdf/report";

export const maxDuration = 60;

/** Real PDF download of a finished report (same secret-token access as the report page). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/report/[id]/pdf">) {
  const { id } = await ctx.params;
  const t = req.nextUrl.searchParams.get("t");
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, t) || r.status !== "complete" || !r.metrics) return new Response("Not found", { status: 404 });

  const view = toView(r);
  const parent = r.source === "rerun" && r.parentReportId ? await getReport(r.parentReportId) : null;
  const previous = parent?.status === "complete" && parent.metrics ? toView(parent) : undefined;
  const q = `?t=${encodeURIComponent(t!)}`;
  try {
    const pdf = await renderReportPdf(view, {
      links: { report: `${appUrl}/r/${r.id}${q}`, answers: `${appUrl}/r/${r.id}/answers${q}`, plan: `${appUrl}/p/${r.id}${q}` },
      previous,
      agencyLogo: await fetchPdfImage(view.whiteLabel?.logoUrl),
    });
    const slug = r.domain.replace(/[^a-z0-9.-]/gi, "-");
    return new Response(new Uint8Array(pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${slug}-ai-visibility-report.pdf"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (e) {
    console.error("[pdf]", e);
    return new Response("Couldn't build the PDF. Please try again, or use your browser's Print > Save as PDF.", { status: 500 });
  }
}
