/** Human labels and small rules for the agency dashboard. Pure, unit-tested in tests/agency-outreach.test.ts. */
import { normalizeDomain } from "@/lib/domains";

export function kindLabel(kind: string) {
  return kind === "teaser" ? "Quick check" : kind === "snapshot" ? "Snapshot" : kind === "pro" ? "Pro" : kind;
}

export function statusLabel(status: string) {
  return status === "complete" ? "Ready" : status === "failed" ? "Failed" : "Building…";
}

/** "Dec 24" this year, "Dec 24, 2026" otherwise. UTC so the server and the reader agree. */
export function shortDate(d: Date, now = new Date()) {
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone: "UTC" };
  if (d.getUTCFullYear() !== now.getUTCFullYear()) opts.year = "numeric";
  return d.toLocaleDateString("en-US", opts);
}

export const isHttpUrl = (u: string | null | undefined) => {
  if (!u || !/^https?:\/\//i.test(u.trim())) return false;
  try {
    return !!new URL(u.trim()).hostname;
  } catch {
    return false;
  }
};

/** Branding is enough to send a client: a name, and a logo or a booking link (so the report says who it's from). */
export function brandReady(a: { agencyName?: string | null; logoUrl?: string | null; bookingUrl?: string | null }) {
  return !!a.agencyName?.trim() && (isHttpUrl(a.logoUrl) || isHttpUrl(a.bookingUrl));
}

export const MAX_BULK = 10;

/**
 * Domains from the bulk quick-check box: one per line (commas also work), normalised, de-duplicated,
 * at most `limit`. Returns what will run and what was skipped as invalid.
 */
export function parseDomains(text: string, limit = MAX_BULK) {
  const domains: string[] = [];
  const invalid: string[] = [];
  for (const line of text.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean)) {
    // "a.com b.com" on one line is two domains; "not a site" is one invalid line, not three.
    const tokens = line.split(/\s+/);
    const parsed = tokens.map((t) => normalizeDomain(t));
    const found = parsed.every(Boolean) ? (parsed as string[]) : [];
    if (!found.length) invalid.push(line);
    for (const d of found) if (!domains.includes(d)) domains.push(d);
  }
  return { domains: domains.slice(0, Math.max(0, limit)), over: Math.max(0, domains.length - Math.max(0, limit)), invalid };
}

/**
 * Team plan links (/p/<id>?s=<shareToken>) in "Copy plan link" and the client email. Off until the /p page accepts
 * the read-only share token (WS3), so no agency ever sends a client a link that 404s. tests/agency-outreach.test.ts
 * fails while this disagrees with app/p/[id]/page.tsx: flip it in the commit that brings in the ?s= plan page.
 */
export const PLAN_VIEWER_LINKS = false;
