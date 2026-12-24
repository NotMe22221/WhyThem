import crypto from "node:crypto";

/** Bump when lib/pdf/report.tsx changes what a PDF looks like, so cached files are re-rendered. */
export const PDF_LAYOUT_VERSION = 4;

type Row = {
  completedAt: Date | null;
  whiteLabel: unknown;
  summary: unknown;
  metrics: unknown;
  recommendations: unknown;
  fixkit: unknown;
};

/**
 * Everything the PDF's content depends on: the stored report data and the agency's white-label settings.
 * A finished report only changes when it is re-completed, edited by an admin or re-branded, so the
 * rendered file is cached per version and re-rendered only when one of these changes.
 */
export function pdfVersion(r: Row) {
  const h = crypto.createHash("sha256");
  h.update(`layout:${PDF_LAYOUT_VERSION}`);
  h.update(String(r.completedAt ? new Date(r.completedAt).getTime() : 0));
  for (const part of [r.whiteLabel, r.summary, r.recommendations, r.fixkit, r.metrics]) h.update(JSON.stringify(part ?? null));
  return h.digest("base64url").slice(0, 22);
}

/**
 * Cache lifetime for a rendered PDF. A white-label PDF whose agency logo couldn't be fetched (slow
 * host, 5xx, wrong type) is kept only briefly so the next download retries the logo; otherwise an
 * unbranded "white-label" PDF would be served for weeks (the version doesn't change on a retry).
 */
export function pdfCacheProfile(logoUrl: string | null | undefined, logo: unknown): "weeks" | "minutes" {
  return logoUrl && !logo ? "minutes" : "weeks";
}
