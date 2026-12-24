import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { env, isProd } from "@/lib/env";
import { legacyUnsubKey, makeSigner, SessionSecretMissing, type Purpose } from "@/lib/signing";

export { SessionSecretMissing };

/**
 * Root key. SESSION_SECRET is preferred. Until it is set in production, derive one from secrets the deployment already
 * has (never published, and every purpose still gets its own derived key), so logins, unsubscribe links and checkout
 * keep working on deploy day. Set SESSION_SECRET to make the key independent of the Stripe/admin secrets.
 */
function rootKey() {
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim().length >= 32) return env.SESSION_SECRET;
  const parts = [env.STRIPE_WEBHOOK_SECRET, env.ADMIN_PASSWORD].filter(Boolean);
  if (isProd && parts.length) {
    console.warn("[session] SESSION_SECRET not set: using a key derived from existing secrets. Set SESSION_SECRET (32+ chars).");
    return crypto.createHash("sha256").update(`whythem-derived-root/${parts.join("/")}`).digest("hex");
  }
  return env.SESSION_SECRET;
}

const signer = makeSigner({
  root: rootKey(),
  prod: isProd,
  // Only for unsubscribe links sent before SESSION_SECRET existed (see lib/signing.ts). Never signs anything new.
  // Pinned in LEGACY_UNSUB_SECRET; until that is set, fall back to the key those links were actually signed with
  // (ADMIN_PASSWORD, else STRIPE_WEBHOOK_SECRET), so already-sent unsubscribe links keep working after this deploy.
  legacy: legacyUnsubKey(env, isProd) ?? (isProd ? (env.ADMIN_PASSWORD ?? env.STRIPE_WEBHOOK_SECRET ?? null) : null),
});

/** Can cookies/links be signed? False in production until SESSION_SECRET is set (everything fails closed). */
export const signingReady = () => signer.ready();

export function signFor(purpose: Purpose, value: string) {
  return signer.sign(purpose, value);
}
export function verifyFor(purpose: Purpose, signed: string | undefined | null) {
  return signer.verify(purpose, signed);
}

/** Verifies an unsubscribe token; returns "unsub:<email>" or null. */
export function verifyUnsubscribe(signed: string | undefined | null) {
  return signer.verifyUnsubscribe(signed);
}
/** @deprecated Unsubscribe-only (kept for app/api/unsubscribe). Use verifyUnsubscribe / verifyFor. */
export const verify = verifyUnsubscribe;

const AGENCY_TTL_MS = 30 * 864e5;
export const ADMIN_TTL_MS = 12 * 36e5;

export async function getAgencySession(): Promise<string | null> {
  const c = await cookies();
  return signer.verifyExpiring("agency", c.get("wt_agency")?.value);
}

export async function setAgencySession(agencyId: string) {
  const c = await cookies();
  c.set("wt_agency", signer.signExpiring("agency", agencyId, AGENCY_TTL_MS), {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: AGENCY_TTL_MS / 1000,
  });
}

/** Admin cookie: signed "admin:<expiry>", valid for 12 hours. */
export async function setAdminSession() {
  const c = await cookies();
  c.set("wt_admin", signer.signExpiring("admin", "admin", ADMIN_TTL_MS), { httpOnly: true, sameSite: "lax", secure: isProd, maxAge: ADMIN_TTL_MS / 1000, path: "/" });
}
export async function clearAdminSession() {
  (await cookies()).delete("wt_admin");
}

export async function isAdmin(): Promise<boolean> {
  const c = await cookies(); // read first so the admin page is always rendered per request
  if (!env.ADMIN_PASSWORD) return !isProd; // local dev without a password: open; production without one: closed
  return signer.verifyExpiring("admin", c.get("wt_admin")?.value) === "admin";
}

/** Constant-time password check (hashing first makes the lengths equal). */
export function adminPasswordOk(given: unknown): boolean {
  if (!env.ADMIN_PASSWORD || typeof given !== "string" || !given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(env.ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}

export function hashToken(t: string) {
  return crypto.createHash("sha256").update(t).digest("hex");
}
