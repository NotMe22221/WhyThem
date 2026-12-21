import "server-only";
import crypto from "node:crypto";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

const SECRET = () => env.ADMIN_PASSWORD ?? env.STRIPE_WEBHOOK_SECRET ?? "dev-secret-change-me";

export function sign(value: string) {
  const mac = crypto.createHmac("sha256", SECRET()).update(value).digest("base64url");
  return `${value}.${mac}`;
}
export function verify(signed: string | undefined | null): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i < 0) return null;
  const value = signed.slice(0, i);
  const expected = sign(value);
  const a = Buffer.from(expected);
  const b = Buffer.from(signed);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? value : null;
}

export async function getAgencySession(): Promise<string | null> {
  const c = await cookies();
  const v = verify(c.get("wt_agency")?.value);
  if (!v) return null;
  const [agencyId, exp] = v.split(":");
  return Number(exp) > Date.now() ? agencyId : null;
}

export async function setAgencySession(agencyId: string) {
  const c = await cookies();
  const exp = Date.now() + 30 * 864e5;
  c.set("wt_agency", sign(`${agencyId}:${exp}`), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 30 * 86400 });
}

export async function isAdmin(): Promise<boolean> {
  const c = await cookies(); // read first so the admin page is always rendered per request
  if (!env.ADMIN_PASSWORD) return process.env.NODE_ENV !== "production";
  return verify(c.get("wt_admin")?.value) === "admin";
}

export function hashToken(t: string) {
  return crypto.createHash("sha256").update(t).digest("hex");
}
