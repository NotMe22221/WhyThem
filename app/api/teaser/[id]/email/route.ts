import { NextRequest, after } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, rateLimit, tokenOk, track } from "@/lib/reports";
import { sendReportReady } from "@/lib/email";

export const maxDuration = 300;

const Body = z.object({ t: z.string().min(10).max(200), email: z.string().email().max(200), consent: z.boolean().optional() });
const DISPOSABLE = /@(mailinator|guerrillamail|10minutemail|tempmail|yopmail|trashmail|sharklasers|getnada|dispostable)\./i;

/** "Email me this result": attach an email (and optional follow-up consent) to a free check after the results are shown. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/teaser/[id]/email">) {
  const { id } = await ctx.params;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Please enter a valid email." }, { status: 400 });
  const email = p.data.email.trim();
  if (DISPOSABLE.test(email)) return Response.json({ error: "Please use your work email." }, { status: 400 });
  const r = await getReport(id);
  if (!r || r.kind !== "teaser" || !tokenOk(r.accessToken, p.data.t)) return Response.json({ error: "Not found" }, { status: 404 });
  // Set once. Old shared links still carry the owner token, so never let a later visitor replace the owner's address.
  if (r.email) return Response.json({ error: "This result has already been emailed. Check your inbox." }, { status: 409 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const [okIp, okEmail] = await Promise.all([rateLimit(`capture:ip:${ip}`, 10, 864e5), rateLimit(`capture:email:${email.toLowerCase()}`, 5, 864e5)]);
  if (!okIp || !okEmail) return Response.json({ error: "Too many requests today. Try again tomorrow." }, { status: 429 });

  const consent = !!p.data.consent;
  const db = await getDb();
  const set = await db
    .update(schema.reports)
    .set({ email, marketingConsent: consent, consentAt: consent ? new Date() : null })
    .where(and(eq(schema.reports.id, r.id), isNull(schema.reports.email)))
    .returning({ id: schema.reports.id });
  if (!set.length) return Response.json({ error: "This result has already been emailed. Check your inbox." }, { status: 409 });
  await track("email_captured", { consent, at: r.status === "complete" ? "results" : "progress" }, r.id);
  if (r.status === "complete") await sendReportReady(r.id).catch((e) => console.error("[email]", e));
  // Captured while a run holds the report: that run read it without an email, so it won't send the result. Wait for
  // it here (a free check takes about a minute) and send it once it's ready. A run that hasn't started yet reads the
  // email itself and sends it, so nothing is sent twice.
  else if (r.status !== "failed" && r.lockedUntil && new Date(r.lockedUntil) > new Date()) after(() => sendWhenReady(r.id));
  return Response.json({ ok: true });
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
