import { NextRequest } from "next/server";
import { ensureShareToken, getReport, rateLimit, reportAccess } from "@/lib/reports";
import { cachedReportPdf, pdfVersion } from "@/lib/pdf/cache";

export const maxDuration = 60;

/** Downloads per report per hour: plenty for a person (and their client), not for a loop. */
const PDF_PER_HOUR = 30;

/** Real PDF download of a finished report: owner link (?t=) or read-only share link (?s=). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/report/[id]/pdf">) {
  const { id } = await ctx.params;
  const r = await getReport(id);
  if (!r || !reportAccess(r, req.nextUrl.searchParams.get("t"), req.nextUrl.searchParams.get("s")) || r.status !== "complete" || !r.metrics) {
    return new Response("Not found", { status: 404 });
  }
  if (!(await rateLimit(`pdf:${id}`, PDF_PER_HOUR, 3600e3))) {
    return new Response("Too many downloads of this report in the last hour. Please try again later.", { status: 429, headers: { "retry-after": "3600" } });
  }

  try {
    // PDFs get forwarded, so they only ever carry the read-only share link, never the owner token
    // (which can start the re-run, take the upgrade credit and edit the action plan).
    const share = await ensureShareToken(r);
    const pdf = await cachedReportPdf(r.id, pdfVersion(r), share);
    if (!pdf) return new Response("Not found", { status: 404 });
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
