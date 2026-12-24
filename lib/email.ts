import "server-only";
import { eq } from "drizzle-orm";
import { Resend } from "resend";
import { env, has, appUrl } from "@/lib/env";
import { dollars, slotLine } from "@/lib/ladder";
import { getSlots } from "@/lib/slots";
import { getDb, schema } from "@/lib/db";
import { POSTAL_ADDRESS } from "@/lib/site";
import { signFor, signingReady } from "@/lib/session";

async function logEmail(name: "email_sent" | "email_failed" | "email_skipped", to: string, subject: string, error?: string) {
  try {
    const db = await getDb();
    // Recipient domain only (no full address) so the events table holds no personal data.
    await db.insert(schema.events).values({ name, props: { toDomain: to.split("@")[1] ?? "", subject: subject.slice(0, 120), error: error?.slice(0, 300) } });
  } catch (e) {
    console.error("[email] could not log", e);
  }
}

/** Signed one-click unsubscribe link (no login needed, can't be forged for someone else's address). */
export function unsubscribeUrl(email: string) {
  return `${appUrl}/api/unsubscribe?u=${encodeURIComponent(Buffer.from(signFor("unsub", `unsub:${email.trim().toLowerCase()}`)).toString("base64url"))}`;
}

export async function isOptedOut(email: string) {
  const db = await getDb();
  const [row] = await db.select({ email: schema.emailOptouts.email }).from(schema.emailOptouts).where(eq(schema.emailOptouts.email, email.trim().toLowerCase()));
  return !!row;
}

/**
 * Marketing emails (follow-ups, checkout reminders, upsells) only go to people who opted in or bought, never after an
 * unsubscribe, and only with a postal address in the footer (CAN-SPAM). Returns false when it was skipped.
 */
export async function sendMarketing(to: string, subject: string, text: string) {
  if (await isOptedOut(to)) {
    await logEmail("email_skipped", to, subject, "unsubscribed");
    return false;
  }
  if (!POSTAL_ADDRESS) {
    await logEmail("email_skipped", to, subject, "POSTAL_ADDRESS not set (required in marketing emails)");
    return false;
  }
  if (!signingReady()) {
    await logEmail("email_skipped", to, subject, "SESSION_SECRET not set (needed to sign the unsubscribe link)");
    return false;
  }
  const unsub = unsubscribeUrl(to);
  const footer = `\n\n--\nYou're getting this because you asked for follow-ups or bought a report on whythem.dev.\nUnsubscribe in one click: ${unsub}\n${POSTAL_ADDRESS}`;
  return send(to, subject, text + footer, { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
}

async function send(to: string, subject: string, text: string, headers?: Record<string, string>) {
  if (!has.resend) {
    console.log(`[email:dev] to=${to} subject="${subject}"\n${text}\n`);
    await logEmail("email_skipped", to, subject, "RESEND_API_KEY not set");
    return true;
  }
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, text, ...(headers ? { headers } : {}) });
    if (error) {
      console.error("[email] send failed", error);
      await logEmail("email_failed", to, subject, `${error.name ?? "error"}: ${error.message ?? JSON.stringify(error)} (from: ${env.EMAIL_FROM})`);
      return false;
    }
    await logEmail("email_sent", to, subject);
    return true;
  } catch (e) {
    console.error("[email] send threw", e);
    await logEmail("email_failed", to, subject, String(e));
    return false;
  }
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
    const m = r.metrics as {
      overall?: { mentionRate?: number; answersTotal?: number; promptsTotal?: number };
      brands?: { name: string; mentionRate: number; isTarget?: boolean }[];
    } | null;
    const slots = await getSlots();
    const total = m?.overall?.answersTotal ?? 0;
    const mine = Math.round((m?.overall?.mentionRate ?? 0) * total);
    const rivals = (m?.brands ?? []).filter((b) => !b.isTarget).slice(0, 3);
    const top = rivals[0];
    const lines = rivals.map((b) => `  • ${b.name}: ${Math.round(b.mentionRate * total)} of ${total} answers`).join("\n");
    const fixes = ((r.recommendations as { title: string }[] | null) ?? []).slice(0, 3).map((f, i) => `  ${i + 1}. ${f.title}`).join("\n");
    const checkout = `${appUrl}/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, teaser: r.id, tt: r.accessToken })}`;
    const subject = top
      ? `${name}: AI mentioned you in ${mine} of ${total} answers (${top.name}: ${Math.round(top.mentionRate * total)})`
      : `${name}: your quick AI visibility check`;
    await send(
      r.email,
      subject,
      `Hi,\n\nWe asked ChatGPT and Perplexity ${m?.overall?.promptsTotal ?? 5} questions your buyers ask. ${name} came up in ${mine} of ${total} answers.\n\n${lines ? `Who came up instead:\n${lines}\n\n` : ""}${fixes ? `Where we'd start:\n${fixes}\n\n` : ""}Your results: ${url}\n\nThis was a quick check. The full report asks 50 questions across ChatGPT, Gemini, Google AI Overviews, Perplexity and Claude (the first three asked 3 times each), lists the exact pages AI reads before recommending ${top?.name ?? "your competitors"}, and gives you a ranked fix plan with ready-to-paste copy.\n\nGet it here (one-time ${dollars(slots.pro.priceCents)}${slotLine(slots.pro) ? `, early-buyer price: ${slotLine(slots.pro)}` : ""}, 7-day money-back guarantee): ${checkout}\n\nQuestions? Just reply.\n\n— ${env.FOUNDER_NAME}`,
    );
  } else if (r.source === "rerun" && r.parentReportId) {
    const [prev] = await db.select({ score: schema.reports.score }).from(schema.reports).where(eq(schema.reports.id, r.parentReportId));
    const before = prev?.score ?? null;
    await send(
      r.email,
      `Your re-run for ${name}: AI Visibility Score ${before ?? "?"} → ${r.score ?? "?"}`,
      `Hi,\n\nYour re-run is ready. Same questions, same competitors, asked again on every engine.\n\nSee what changed (score, mentions per engine, questions won and lost): ${url}#changes\n\n${summary.summary ?? ""}\n\nQuestions? Just reply to this email.\n\n— ${env.FOUNDER_NAME}`,
    );
  } else {
    await send(
      r.email,
      `Your AI Visibility Report for ${name} is ready`,
      `Hi,\n\nYour report is ready: ${url}\n\nHeadline: ${summary.headline ?? ""}\n\n${summary.summary ?? ""}\n\nYour action plan (tick tasks off, share with your team, add to your calendar or Notion/Trello/Asana):\n${appUrl}/p/${r.id}?t=${r.accessToken}\n\nQuestions? Just reply to this email.\n\n— ${env.FOUNDER_NAME}`,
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

/** Ops alert to the owner (ADMIN_EMAIL). Never sent to customers. */
export async function sendAdminAlert(subject: string, text: string) {
  if (!env.ADMIN_EMAIL) {
    console.warn(`[alert] ${subject}\n${text}`);
    return;
  }
  await send(env.ADMIN_EMAIL, `[WhyThem alert] ${subject}`, text);
}
