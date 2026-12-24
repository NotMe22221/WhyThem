import crypto from "node:crypto";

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
  h.update(String(r.completedAt ? new Date(r.completedAt).getTime() : 0));
  for (const part of [r.whiteLabel, r.summary, r.recommendations, r.fixkit, r.metrics]) h.update(JSON.stringify(part ?? null));
  return h.digest("base64url").slice(0, 22);
}
