import "server-only";
import { eq } from "drizzle-orm";
import { Resend } from "resend";
import { env, has, appUrl } from "@/lib/env";
import { getDb, schema } from "@/lib/db";

async function send(to: string, subject: string, text: string) {
  if (!has.resend) {
    console.log(`[email:dev] to=${to} subject="${subject}"\n${text}\n`);
    return;
  }
  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, text });
  if (error) console.error("[email] send failed", error);
}

export function reportUrl(r: { id: string; accessToken: string }) {
  return `${appUrl}/r/${r.id}?t=${r.accessToken}`;
}

export async function sendReportReady(reportId: string) {
  const db = await getDb();
  const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, reportId));
  if (!r?.email) return;
  const summary = (r.summary as { headline?: string; summary?: string } | null) ?? {};
  const name = (r.metrics as { site?: { brandName?: string } } | null)?.site?.brandName ?? r.domain;
  const url = r.kind === "teaser" ? `${appUrl}/t/${r.id}?t=${r.accessToken}` : reportUrl(r);
  if (r.kind === "teaser") {
    await send(
      r.email,
      `${name}: ${summary.headline ?? "your quick AI visibility check"}`,
      `Hi,\n\nYour quick AI visibility check for ${name} is ready:\n${url}\n\n${summary.summary ?? ""}\n\nThe full report shows every AI engine, the exact pages AI reads before recommending your competitors, and a 30/60/90-day fix plan. It's a one-time $149 report, ready in about 10 minutes.\n\n— ${env.FOUNDER_NAME}`,
    );
  } else {
    await send(
      r.email,
      `Your AI Visibility Report for ${name} is ready`,
      `Hi,\n\nYour report is ready: ${url}\n\nHeadline: ${summary.headline ?? ""}\n\n${summary.summary ?? ""}\n\nStart with section 9 — your 30-day plan.\n\nQuestions? Just reply to this email.\n\n— ${env.FOUNDER_NAME}`,
    );
  }
}

export async function sendGenerating(reportId: string) {
  const db = await getDb();
  const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, reportId));
  if (!r?.email) return;
  await send(
    r.email,
    `We're generating your AI Visibility Report for ${r.domain}`,
    `Thanks for your order.\n\nYour report usually takes about 10 minutes. You can watch progress here:\n${reportUrl(r)}\n\nWe'll email you as soon as it's ready.\n\n— ${env.FOUNDER_NAME}`,
  );
}

export async function sendMagicLink(email: string, url: string) {
  await send(email, "Your WhyThem sign-in link", `Click to sign in to your agency dashboard (valid for 30 minutes):\n${url}\n\nIf you didn't request this, ignore this email.`);
}

export async function sendAgencyWelcome(email: string, url: string, credits: number) {
  await send(
    email,
    "Your WhyThem agency pack is ready",
    `Thanks for buying an agency pack — you have ${credits} white-label reports.\n\nSet up your branding and run your first client report here:\n${url}\n\nTip: start with a prospect you're pitching this month.\n\n— ${env.FOUNDER_NAME}`,
  );
}
