import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { getReport } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { appUrl } from "@/lib/env";
import { fetchPdfImage, renderReportPdf } from "./report";
import { answerStats } from "@/lib/report-stats";

import { pdfCacheProfile } from "./version";

export { pdfVersion } from "./version";

/**
 * Renders the report PDF once per (report, version) and serves later downloads from the shared
 * remote cache (about 1 s of CPU and a logo fetch saved per download). Returns null if the report
 * isn't renderable. The share token is an argument only because the PDF links back to the read-only report view;
 * callers must check access to the report before calling.
 */
export async function cachedReportPdf(id: string, version: string, shareToken: string): Promise<Uint8Array | null> {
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
  // Re-runs compare with the run before; a Snapshot upgrade compares with its Snapshot (contract 4).
  const parent = (r.source === "rerun" || r.source === "upgrade") && r.parentReportId ? await getReport(r.parentReportId) : null;
  const previous = parent?.status === "complete" && parent.metrics ? toView(parent) : undefined;
  // Read-only share link only: a forwarded PDF must never carry the owner token.
  const share = `?s=${encodeURIComponent(shareToken)}`;
  const pdf = await renderReportPdf(view, {
    // The plan's team link (?s=) lets "Start here" task 1 open the same task in the action plan.
    links: { report: `${appUrl}/r/${r.id}${share}`, answers: `${appUrl}/r/${r.id}/answers${share}`, plan: `${appUrl}/p/${r.id}${share}` },
    previous,
    agencyLogo,
    stats: await answerStats(view),
  });
  return new Uint8Array(pdf);
}
