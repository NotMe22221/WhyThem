import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getReport } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { appUrl } from "@/lib/env";
import { fetchPdfImage, renderReportPdf } from "./report";

import { pdfCacheProfile } from "./version";

export { pdfVersion } from "./version";

/**
 * Renders the report PDF once per (report, version) and serves later downloads from the shared
 * remote cache (about 1 s of CPU and a logo fetch saved per download). Returns null if the report
 * isn't renderable. The token is an argument only because the PDF links back to the report with it;
 * callers must check it against the report before calling.
 */
export async function cachedReportPdf(id: string, version: string, token: string): Promise<Uint8Array | null> {
  "use cache: remote";
  cacheTag(`report-pdf:${id}`);
  void version; // part of the cache key
  const r = await getReport(id);
  if (!r || r.status !== "complete" || !r.metrics) {
    cacheLife("minutes");
    return null;
  }
  const view = toView(r);
  // Fetch the logo first: its outcome decides how long this PDF may be cached (exactly one cacheLife call runs).
  const logoUrl = view.whiteLabel?.logoUrl;
  const agencyLogo = await fetchPdfImage(logoUrl);
  if (pdfCacheProfile(logoUrl, agencyLogo) === "minutes") cacheLife("minutes");
  else cacheLife("weeks");
  const parent = r.source === "rerun" && r.parentReportId ? await getReport(r.parentReportId) : null;
  const previous = parent?.status === "complete" && parent.metrics ? toView(parent) : undefined;
  const q = `?t=${encodeURIComponent(token)}`;
  const pdf = await renderReportPdf(view, {
    links: { report: `${appUrl}/r/${r.id}${q}`, answers: `${appUrl}/r/${r.id}/answers${q}`, plan: `${appUrl}/p/${r.id}${q}` },
    previous,
    agencyLogo,
  });
  return new Uint8Array(pdf);
}
