import "server-only";
import { ImageResponse } from "next/og";
import { cacheLife, cacheTag } from "next/cache";
import { appUrl } from "@/lib/env";
import { PDF_LAYOUT_VERSION } from "@/lib/pdf/version";
import { renderReportPdf } from "@/lib/pdf/report";
import { answerStats } from "@/lib/report-stats";
import { getSampleView } from "./sample-data";
import { EXAMPLE_AGENCY, withExampleLabel } from "./example-agency";

/** PNG initials logo for the PDF cover (react-pdf takes PNG/JPEG only). */
async function exampleLogoPng() {
  const img = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: EXAMPLE_AGENCY.primaryColor, borderRadius: 40, color: "#fff", fontSize: 76, fontWeight: 700 }}>
        {EXAMPLE_AGENCY.initials}
      </div>
    ),
    { width: 160, height: 160 },
  );
  return { data: Buffer.from(await img.arrayBuffer()), format: "png" as const };
}

/**
 * The white-label sample PDF, rendered once per sample report and PDF layout version (both are in the cache key) and
 * refreshed when a new sample completes (tag "sample"). Null when there is no sample yet.
 */
export async function samplePdf(layout: number = PDF_LAYOUT_VERSION): Promise<{ pdf: Uint8Array; slug: string } | null> {
  "use cache";
  cacheTag("sample");
  void layout; // part of the cache key
  const base = await getSampleView();
  if (!base) {
    cacheLife("minutes");
    return null;
  }
  cacheLife("days");
  const r = withExampleLabel(base, "pdf");
  const pdf = await renderReportPdf(r, {
    // The online version of this sample (the white-label web view), never the report's own share link.
    links: { report: `${appUrl}/sample?view=agency` },
    agencyLogo: await exampleLogoPng(),
    stats: await answerStats(base),
  });
  return { pdf: new Uint8Array(pdf), slug: r.domain.replace(/[^a-z0-9.-]/gi, "-") };
}
