import "server-only";
import { eq } from "drizzle-orm";
import { Resend } from "resend";
import { env, has, appUrl } from "@/lib/env";
import { dollars, slotLine } from "@/lib/ladder";
import { getSlots } from "@/lib/slots";
import { getDb, schema } from "@/lib/db";
import { POSTAL_ADDRESS } from "@/lib/site";
import { signFor, signingReady } from "@/lib/session";
import { compareRuns, scopeLine, type RunLike } from "@/lib/compare";
import { hasRerun, rerunWindow } from "@/lib/rerun";
import { ensureCheckHold, heldOrLive, holdPrices, holdUntilUtc } from "@/lib/price-hold";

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
 * What happened to one email. "logged": no RESEND_API_KEY, so it was only written to the log (local dev). "rejected":
 * the provider definitely refused it (4xx other than an idempotency conflict, or 429): nothing was delivered, safe to
 * try again. "unknown": network error, 5xx or an idempotency conflict: it may or may not have been delivered.
 */
export type SendStatus = "sent" | "logged" | "unsubscribed" | "skipped" | "rejected" | "unknown";

/**
 * Marketing emails (follow-ups, checkout reminders, upsells) only go to people who opted in or bought, never after an
 * unsubscribe, and only with a postal address in the footer (CAN-SPAM). Returns false when it was skipped.
 */
export async function sendMarketing(to: string, subject: string, text: string) {
  const s = await sendMarketingStatus(to, subject, text);
  return s === "sent" || s === "logged";
}

/**
 * sendMarketing with the exact outcome. `idempotencyKey` is passed to Resend, which then drops a repeat of the same
 * email with the same key for 24 hours (so a retry after an ambiguous failure can't send it twice).
 */
export async function sendMarketingStatus(to: string, subject: string, text: string, opts: { idempotencyKey?: string } = {}): Promise<SendStatus> {
  if (await isOptedOut(to)) {
    await logEmail("email_skipped", to, subject, "unsubscribed");
    return "unsubscribed";
  }
  if (!POSTAL_ADDRESS) {
    await logEmail("email_skipped", to, subject, "POSTAL_ADDRESS not set (required in marketing emails)");
    return "skipped";
  }
  if (!signingReady()) {
    await logEmail("email_skipped", to, subject, "SESSION_SECRET not set (needed to sign the unsubscribe link)");
    return "skipped";
  }
  const unsub = unsubscribeUrl(to);
  const footer = `\n\n--\nYou're getting this because you asked for follow-ups or bought a report on whythem.dev.\nUnsubscribe in one click: ${unsub}\n${POSTAL_ADDRESS}`;
  return sendStatus(to, subject, text + footer, { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, opts.idempotencyKey);
}

/** Is a Resend error a definite refusal (nothing delivered)? 409 means the idempotency key was already used: unknown. Pure. */
export function definitelyNotSent(statusCode: number | null | undefined): boolean {
  return statusCode != null && statusCode >= 400 && statusCode < 500 && statusCode !== 409;
}

async function send(to: string, subject: string, text: string, headers?: Record<string, string>) {
  const s = await sendStatus(to, subject, text, headers);
  return s === "sent" || s === "logged";
}

async function sendStatus(to: string, subject: string, text: string, headers?: Record<string, string>, idempotencyKey?: string): Promise<SendStatus> {
  if (!has.resend) {
    console.log(`[email:dev] to=${to} subject="${subject}"\n${text}\n`);
    await logEmail("email_skipped", to, subject, "RESEND_API_KEY not set");
    return "logged";
  }
  try {
    const resend = new Resend(env.RESEND_API_KEY);
    const { error } = await resend.emails.send({ from: env.EMAIL_FROM, to, subject, text, ...(headers ? { headers } : {}) }, idempotencyKey ? { idempotencyKey } : undefined);
    if (error) {
      console.error("[email] send failed", error);
      await logEmail("email_failed", to, subject, `${error.name ?? "error"}: ${error.message ?? JSON.stringify(error)} (from: ${env.EMAIL_FROM})`);
      return definitelyNotSent(error.statusCode) ? "rejected" : "unknown";
    }
    await logEmail("email_sent", to, subject);
    return "sent";
  } catch (e) {
    console.error("[email] send threw", e);
    await logEmail("email_failed", to, subject, String(e));
    return "unknown";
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
  const wl = r.whiteLabel as { agencyName?: string; showPoweredBy?: boolean } | null;
  if (r.agencyId || wl) {
    // White-label (agency) reports: the reader is the agency (the dashboard tells them to use their own address), so
    // the email hands them the client's read-only link (their branding), the team plan link and their owner link.
    // No WhyThem pricing or checkout links.
    const { ensureShareToken } = await import("@/lib/reports");
    const s = await ensureShareToken(r);
    const mail = whiteLabelReadyEmail({
      kind: r.kind,
      domain: r.domain,
      name,
      clientUrl: `${appUrl}/${r.kind === "teaser" ? "t" : "r"}/${r.id}?s=${s}`,
      teamPlanUrl: `${appUrl}/p/${r.id}?s=${s}`,
      ownerUrl: url,
      headline: summary.headline,
      dashboard: !!r.agencyId,
      poweredBy: !!wl?.showPoweredBy,
    });
    await send(r.email, mail.subject, mail.text);
    return;
  }
  if (r.kind === "teaser") {
    const m = r.metrics as {
      overall?: { mentionRate?: number; answersTotal?: number; promptsTotal?: number };
      brands?: { name: string; mentionRate: number; isTarget?: boolean }[];
    } | null;
    const slots = await getSlots();
    // The free check's 48-hour price hold (created once, here or on the result page; never extended).
    const hold = await ensureCheckHold(r).catch((e) => {
      console.error("[hold]", e);
      return null;
    });
    const held = hold && Date.parse(hold.expiresAt) > Date.now() ? heldOrLive(hold, { snapshot: slots.snapshot.priceCents, pro: slots.pro.priceCents }) : null;
    const holdLine = held && hold ? `\n\nYour price is held: ${holdPrices(held)} until ${holdUntilUtc(hold.expiresAt)}, even if the early-buyer price goes up meanwhile. The link below charges it automatically.` : "";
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
      `Hi,\n\nWe asked ChatGPT and Perplexity ${m?.overall?.promptsTotal ?? 5} questions your buyers ask. ${name} came up in ${mine} of ${total} answers.\n\n${lines ? `Who came up instead:\n${lines}\n\n` : ""}${fixes ? `Where we'd start:\n${fixes}\n\n` : ""}Your results: ${url}\n\nThis was a quick check. The full report asks 50 questions across ChatGPT, Gemini, Google AI Overviews, Perplexity and Claude (the first three asked 3 times each), lists the exact pages AI reads before recommending ${top?.name ?? "your competitors"}, and gives you a ranked fix plan with ready-to-paste copy.${holdLine}\n\nGet it here (one-time ${dollars(held?.pro ?? slots.pro.priceCents)}${!held && slotLine(slots.pro) ? `, early-buyer price: ${slotLine(slots.pro)}` : ""}, 7-day money-back guarantee): ${checkout}\n\nQuestions? Just reply.\n\n— ${env.FOUNDER_NAME}`,
    );
  } else if (r.source === "rerun" && r.parentReportId) {
    const [prev] = await db.select().from(schema.reports).where(eq(schema.reports.id, r.parentReportId));
    const mail = rerunReadyEmail({ name, url, before: prev?.metrics ? (prev.metrics as RunLike["metrics"]) : null, now: r.metrics as RunLike["metrics"] | null });
    await send(r.email, mail.subject, mail.text);
  } else {
    const done = r.completedAt ?? new Date();
    const window = (await hasRerun(r)) ? rerunWindow(done) : null;
    await send(
      r.email,
      `Your AI Visibility Report for ${name} is ready`,
      `Hi,\n\nYour report is ready: ${url}\n\nHeadline: ${summary.headline ?? ""}\n\n${summary.summary ?? ""}\n\nYour action plan (tick tasks off, share with your team, add to your calendar or Notion/Trello/Asana):\n${appUrl}/p/${r.id}?t=${r.accessToken}\n\n${window ? `${rerunWindowLine(r.kind, window)}\n\n` : ""}Can't find this email later? Get your links again at ${appUrl}/reports\n\nQuestions? Just reply to this email.\n\n— ${env.FOUNDER_NAME}`,
    );
  }
}

const longDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/** "Your free re-run opens January 2 and closes February 23; we'll remind you." Pure. */
export function rerunWindowLine(kind: string, w: { from: Date; until: Date }) {
  return `Your ${kind === "pro" ? "free" : "included"} re-run opens ${longDay(w.from)} and closes ${longDay(w.until)}; we'll remind you.`;
}

/** The re-run-finished email: leads with the same tested verdict as the report's "What changed" section. Pure. */
export function rerunReadyEmail(x: { name: string; url: string; before: RunLike["metrics"] | null; now: RunLike["metrics"] | null }) {
  const c = x.before && x.now ? compareRuns({ metrics: x.before }, { metrics: x.now }) : null;
  const has = !!c && c.overall.before.n > 0 && c.overall.now.n > 0;
  return {
    subject: has ? `Your re-run for ${x.name}: ${c!.headline}` : `Your re-run for ${x.name} is ready`,
    text: `Hi,\n\nYour re-run is ready. Same questions, same competitors, asked again on every engine.\n\n${has ? `${c!.verdict}\n${scopeLine(c!)} AI answers vary from run to run, so we only call a change clear when it's bigger than that noise.\n\n` : ""}See what changed, question by question and engine by engine: ${x.url}#changes\n\nQuestions? Just reply to this email.\n\n— ${env.FOUNDER_NAME}`,
  };
}

/** One line per report for the "email me my links" email. Pure. */
export type ReportLinkItem = {
  kind: string;
  domain: string;
  brand: string;
  date: Date;
  url: string;
  planUrl?: string | null;
  rerun?: string | null;
  building?: boolean;
  isRerun?: boolean;
  /** For a re-run or an upgrade: the date of the report it follows (listed just above it). */
  follows?: { date: Date; how: "rerun" | "upgrade" } | null;
};

export function reportLinksEmail(items: ReportLinkItem[]) {
  const paid = items.filter((i) => i.kind !== "teaser");
  const free = items.filter((i) => i.kind === "teaser");
  const kindName = (k: string) => (k === "pro" ? "Pro Report" : k === "snapshot" ? "Snapshot" : "Free check");
  const block = (i: ReportLinkItem) => {
    const pad = i.follows ? "      " : "  ";
    return [
      `${i.follows ? "  ↳ " : ""}${i.brand} (${i.domain}) · ${kindName(i.kind)}${i.isRerun ? " re-run" : ""} · ${longDay(i.date)}${i.building ? " · still building" : ""}${
        i.follows ? ` (${i.follows.how === "upgrade" ? "upgraded from your" : "re-run of your"} ${longDay(i.follows.date)} ${i.follows.how === "upgrade" ? "Snapshot" : "report"})` : ""
      }`,
      `${pad}Report: ${i.url}`,
      i.planUrl ? `${pad}Action plan: ${i.planUrl}` : "",
      i.rerun ? `${pad}Re-run: ${i.rerun}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  };
  const sections = [
    paid.length ? `Your reports:\n\n${paid.map(block).join("\n\n")}` : "",
    free.length ? `${paid.length ? "Your recent free checks" : "Your free checks"}:\n\n${free.map(block).join("\n\n")}` : "",
  ].filter(Boolean);
  return {
    subject: "Your WhyThem report links",
    text: `Hi,\n\nYou asked for your report links. These links are private: anyone with them can open the report, so share the read-only link inside each report instead.\n\n${sections.join("\n\n")}\n\nDidn't ask for this? Ignore this email; nobody else got these links.\n\n— ${env.FOUNDER_NAME}`,
  };
}

/** Send the links email (transactional: the person asked for it on /reports). */
export async function sendReportLinks(to: string, items: ReportLinkItem[]) {
  if (!items.length) return false;
  const mail = reportLinksEmail(items);
  return send(to, mail.subject, mail.text);
}

/**
 * The "report ready" email for agency (white-label) reports, written for the agency: which link goes to the client
 * (read-only, their branding), which to the client's team, and which one they keep. No WhyThem pricing or checkout.
 * Pure, so it can be tested.
 */
export function whiteLabelReadyEmail(x: {
  kind: string;
  domain: string;
  name: string;
  /** Read-only ?s= link to the report (/r, or /t for a quick check). */
  clientUrl: string;
  /** Read-only ?s= link to the action plan (team members can tick tasks off). */
  teamPlanUrl: string;
  /** The agency's own ?t= link. */
  ownerUrl: string;
  headline?: string;
  /** Link the agency dashboard (agency-account reports). */
  dashboard?: boolean;
  /** The agency turned on the small "Powered by WhyThem" line (BrandSetup), so the client pages show it. */
  poweredBy?: boolean;
}) {
  const what = x.kind === "teaser" ? "quick check" : x.kind === "pro" ? "Pro Report" : "Snapshot";
  const client = x.name && x.name.toLowerCase() !== x.domain.toLowerCase() ? `${x.name} (${x.domain})` : x.domain;
  return {
    subject: `The ${what} for ${x.domain} is ready`,
    text: [
      "Hi,",
      `The ${what} for ${client} is ready.${x.headline ? `\n\nHeadline: ${x.headline}` : ""}`,
      `Send your client this read-only link (${x.poweredBy ? 'your branding, with the small "Powered by WhyThem" line you turned on' : "your branding, no WhyThem"}):\n${x.clientUrl}`,
      x.kind === "teaser" ? "" : `Plan link for their team (they can tick tasks off; progress is shared):\n${x.teamPlanUrl}`,
      `Your owner link (keep this one for yourself):\n${x.ownerUrl}`,
      x.dashboard ? `All your client reports are in your dashboard: ${appUrl}/agency` : "",
      `— ${env.FOUNDER_NAME}`,
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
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
  await send(
    email,
    "Your WhyThem sign-in link",
    `Open this link to sign in to your agency dashboard:\n${url}\n\nIt works once, for 30 minutes. Expired? Get a fresh one at ${appUrl}/agency/signin\n\nIf you didn't request this, ignore this email.`,
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Paid agency pack. (The link comes from lib/fulfill.ts and currently works for 30 minutes.) */
export async function sendAgencyWelcome(email: string, url: string, credits: number) {
  await send(
    email,
    "Your WhyThem agency pack is ready",
    `Thanks for buying an agency pack. You have ${plural(credits, "white-label report")}.\n\nSet up your branding and run your first client report here (the link works once, for 30 minutes):\n${url}\n\nExpired? Get a fresh link any time at ${appUrl}/agency/signin with this email address.\n\nTip: start with a prospect you're pitching this month.\n\n— ${env.FOUNDER_NAME}`,
  );
}

/** Free agency trial: confirm the email first; the account is created when the link is used. */
export async function sendAgencyTrialConfirm(email: string, domain: string, url: string) {
  await send(
    email,
    "Confirm your email to start your free white-label report",
    `Hi,\n\nSomeone (hopefully you) asked for a free WhyThem agency trial for ${domain}.\n\nConfirm your email to open your agency account: 1 free white-label Snapshot report and 5 quick checks, no card needed. Run it on a prospect you're pitching.\n\n${url}\n\nThis link works for 24 hours. After that, request the trial again at ${appUrl}/agencies.\n\nDidn't ask for this? Ignore this email and nothing happens.\n\n— ${env.FOUNDER_NAME}`,
  );
}

/** Trial requested for a domain that already has an account (the API answers the same either way, so this goes by email). */
export async function sendAgencyAlreadyExists(email: string, domain: string, signinUrl: string | null) {
  await send(
    email,
    "Your agency already has a WhyThem account",
    signinUrl
      ? `Hi,\n\n${domain} already has a WhyThem agency account, and this email can sign in to it:\n${signinUrl}\n\nThe link works once, for 30 minutes. Expired? Get a fresh one at ${appUrl}/agency/signin\n\n— ${env.FOUNDER_NAME}`
      : `Hi,\n\nSomeone (hopefully you) asked for a free WhyThem agency trial for ${domain}, but ${domain} already has an agency account, so we didn't open a second one.\n\nAsk the colleague who set it up to sign in at ${appUrl}/agency/signin, or reply to this email and we'll help.\n\nDidn't ask for this? Ignore this email.\n\n— ${env.FOUNDER_NAME}`,
  );
}

/** Ops alert to the owner (ADMIN_EMAIL). Never sent to customers. */
/**
 * The license key email (lib/licenses licenseEmail): transactional (it delivers what was bought), so it goes even to
 * people who unsubscribed from follow-ups, and carries no marketing. Returns false when sending failed.
 */
export async function sendLicenseKey(to: string, mail: { subject: string; text: string }) {
  return send(to, mail.subject, mail.text);
}

export async function sendAdminAlert(subject: string, text: string) {
  if (!env.ADMIN_EMAIL) {
    console.warn(`[alert] ${subject}\n${text}`);
    return;
  }
  await send(env.ADMIN_EMAIL, `[WhyThem alert] ${subject}`, text);
}
