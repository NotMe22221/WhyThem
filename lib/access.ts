import crypto from "node:crypto";

export function tokenOk(expected: string | null | undefined, given: string | null | undefined) {
  if (!expected || !given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Who is looking at a report: "owner" holds the private access token (?t=, from their email or the page they created);
 * "viewer" holds the read-only share token (?s=, from a link the owner shared). Viewers see results only: no email
 * capture, no checkout prefill, no plan edits, no re-run, no upgrade credit.
 */
export type Access = "owner" | "viewer";
export function reportAccess(r: { accessToken: string; shareToken?: string | null }, t: string | null | undefined, s?: string | null): Access | null {
  if (tokenOk(r.accessToken, t)) return "owner";
  if (tokenOk(r.shareToken, s)) return "viewer";
  return null;
}
