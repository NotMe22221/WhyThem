import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, rateLimit, tokenOk, track } from "@/lib/reports";
import { sendReportReady } from "@/lib/email";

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
  await track("email_captured", { consent, at: "results" }, r.id);
  if (r.status === "complete") await sendReportReady(r.id).catch((e) => console.error("[email]", e));
  return Response.json({ ok: true });
}
