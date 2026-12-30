import "server-only";
import type { NextRequest } from "next/server";
import { adminPasswordOk, isAdmin } from "@/lib/session";
import { adminLoginAttempt } from "@/lib/admin-login";
import { clientKey } from "@/lib/guards";

/**
 * Admin-only API access: the admin session cookie, or `Authorization: Bearer <ADMIN_PASSWORD>`. A bearer attempt goes
 * through the same brute-force brake as the /admin sign-in form, so this adds no easier way in.
 * Returns null when allowed, or the response to send.
 */
export async function adminApiAuth(req: NextRequest): Promise<Response | null> {
  if (await isAdmin()) return null;
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return new Response("Not found", { status: 404 });
  const result = await adminLoginAttempt(clientKey(req), adminPasswordOk(m[1].trim()));
  if (result === "ok") return null;
  return Response.json({ error: result === "limit" ? "Too many wrong attempts. Try again in an hour." : "Unauthorized" }, { status: result === "limit" ? 429 : 401 });
}
