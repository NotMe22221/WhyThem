import { NextRequest, after } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, rateLimit, tokenOk, track } from "@/lib/reports";
import { sendReportReady } from "@/lib/email";
import { CAPTURE_ERRORS, type CaptureErrorCode } from "@/lib/teaser";

export const maxDuration = 300;

const Body = z.object({ t: z.string().min(10).max(200), email: z.string().email().max(200), consent: z.boolean().optional() });
const DISPOSABLE = /@(mailinator|guerrillamail|10minutemail|tempmail|yopmail|trashmail|sharklasers|getnada|dispostable)\./i;

type Outcome = { ok: true } | { ok: false; code: CaptureErrorCode; status: number };

/**
 * "Email me this result": attach an email (and optional follow-up consent) to a free check after the results are shown.
 * JSON from the hydrated form; a native form post (JavaScript off or not loaded yet) gets a 303 back to the result page,
 * with ?emailed=1 or ?email_error=<code> for the page to show.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/teaser/[id]/email">) {
  const { id } = await ctx.params;
  const native = !(req.headers.get("content-type") ?? "").includes("application/json");
  const raw = native ? await captureInputFromForm(req) : await req.json().catch(() => null);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const out = await capture(id, raw, ip);
  if (native) {
    const t = typeof raw?.t === "string" ? raw.t : "";
    if (!out.ok && out.code === "not_found") return Response.json({ error: "Not found" }, { status: 404 });
    const qs = new URLSearchParams({ t, ...(out.ok ? { emailed: "1" } : { email_error: out.code }) });
    return new Response(null, { status: 303, headers: { location: `/t/${id}?${qs}${out.ok ? "" : "#rec-h"}` } });
  }
  return out.ok ? Response.json({ ok: true }) : Response.json({ error: CAPTURE_ERRORS[out.code], code: out.code }, { status: out.status });
}

async function captureInputFromForm(req: NextRequest) {
  const fd = await req.formData().catch(() => null);
  const str = (k: string) => {
    const v = fd?.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return { t: str("t") ?? "", email: str("email") ?? "", consent: str("consent") === "on" };
}

async function capture(id: string, body: unknown, ip: string): Promise<Outcome> {
  const fail = (code: CaptureErrorCode, status: number): Outcome => ({ ok: false, code, status });
  const p = Body.safeParse(body);
  if (!p.success) return fail("invalid", 400);
  const email = p.data.email.trim();
  if (DISPOSABLE.test(email)) return fail("work_email", 400);
  const r = await getReport(id);
  if (!r || r.kind !== "teaser" || !tokenOk(r.accessToken, p.data.t)) return fail("not_found", 404);
  // Set once. Old shared links still carry the owner token, so never let a later visitor replace the owner's address.
  if (r.email) return fail("already", 409);

  const [okIp, okEmail] = await Promise.all([rateLimit(`capture:ip:${ip}`, 10, 864e5), rateLimit(`capture:email:${email.toLowerCase()}`, 5, 864e5)]);
  if (!okIp || !okEmail) return fail("rate_limited", 429);

  const consent = !!p.data.consent;
  const db = await getDb();
  const set = await db
    .update(schema.reports)
    .set({ email, marketingConsent: consent, consentAt: consent ? new Date() : null })
    .where(and(eq(schema.reports.id, r.id), isNull(schema.reports.email)))
    .returning({ id: schema.reports.id });
  if (!set.length) return fail("already", 409);
  await track("email_captured", { consent, at: r.status === "complete" ? "results" : "progress" }, r.id);
  if (r.status === "complete") await sendReportReady(r.id).catch((e) => console.error("[email]", e));
  // Captured while a run holds the report: that run read it without an email, so it won't send the result. Wait for
  // it here (a free check takes about a minute) and send it once it's ready. A run that hasn't started yet reads the
  // email itself and sends it, so nothing is sent twice.
  else if (r.status !== "failed" && r.lockedUntil && new Date(r.lockedUntil) > new Date()) after(() => sendWhenReady(r.id));
  return { ok: true };
}

const WAIT_MS = 270_000;
const STEP_MS = 3_000;

async function sendWhenReady(id: string, wait = WAIT_MS) {
  const until = Date.now() + wait;
  while (Date.now() < until) {
    await new Promise((res) => setTimeout(res, STEP_MS));
    const now = await getReport(id).catch(() => null);
    if (!now || now.status === "failed") return;
    if (now.status === "complete") {
      await sendReportReady(id).catch((e) => console.error("[email]", e));
      return;
    }
  }
  console.warn(`[email] free check ${id} not finished after ${Math.round(wait / 1000)}s: result email not sent`);
}
