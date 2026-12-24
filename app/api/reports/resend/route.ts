import { NextRequest, after } from "next/server";
import { z } from "zod";
import { RESEND_REPLY, emailReportLinks, rateLimit } from "@/lib/reports";
import { clientKey } from "@/lib/guards";

const Email = z.string().trim().toLowerCase().email().max(200);

/**
 * "Email me my report links": sends every report for an address to that address (never anywhere else).
 * Rate-limited per IP and per address. Accepts JSON ({ email }) or a plain form post (works without JavaScript).
 */
export async function POST(req: NextRequest) {
  const form = !(req.headers.get("content-type") ?? "").includes("application/json");
  const raw = form ? (await req.formData().catch(() => null))?.get("email") : ((await req.json().catch(() => null)) as { email?: unknown } | null)?.email;
  const reply = (status = 200, message = RESEND_REPLY) =>
    form ? Response.redirect(new URL(`/reports?${status === 200 ? "sent=1" : status === 429 ? "busy=1" : "invalid=1"}`, req.nextUrl), 303) : Response.json({ message }, { status });
  const email = Email.safeParse(raw);
  if (!email.success) return reply(400, "Enter a valid email address.");
  if (!(await rateLimit(`resend:ip:${clientKey(req)}`, 10, 36e5))) return reply(429, "Too many requests from this connection. Try again in an hour.");
  // Per address: quietly do nothing past the limit (same answer), so nobody can flood someone's inbox.
  if (await rateLimit(`resend:${email.data}`, 3, 864e5)) {
    // After the response, so the reply takes the same time whether or not the address has reports.
    after(() => emailReportLinks(email.data).catch((e) => console.error("[reports/resend]", e)));
  }
  return reply();
}
