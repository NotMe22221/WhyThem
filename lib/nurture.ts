import "server-only";
import crypto from "node:crypto";
import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, env, isProd } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { track } from "@/lib/reports";
import { isOptedOut, sendMarketing } from "@/lib/email";
import { LADDER, START_SLOTS, dollars, slotLine, type LadderTier, type PriceRiseEvent, type Slots } from "@/lib/ladder";
import { getSlots, recentRises, slotsAt } from "@/lib/slots";
import { CHECK_HOLD, activeHold, addHold, holdPrices, holdUntilUtc, holdsOf, newHold, type HeldTier, type PriceHold } from "@/lib/price-hold";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import { upgradeCreditCents } from "@/lib/upgrade";
import { PRODUCT_NEWS_CONSENT_SINCE } from "@/lib/consent";
import { quotedProductCents } from "@/lib/money";
import { GUARANTEE } from "@/lib/guarantee";
import { TIERS } from "@/lib/pipeline/presets";
import { RERUN_FROM_DAYS, RERUN_UNTIL_DAYS, rerunEntitled, rerunWindow } from "@/lib/rerun";
import { gateReportPlan } from "@/lib/plan-free";
import { taskAnchor, weekTasks } from "@/lib/plan";
import { compareRuns, type Comparison, type RunLike } from "@/lib/compare";
import { toView } from "@/lib/view-load";

/*
 * Follow-up emails. Every send is opt-in (free-check leads who ticked the box, people who ticked it at checkout)
 * or to existing buyers, goes through sendMarketing (unsubscribe + postal address), and happens once per step.
 * Runs hourly from /api/cron/nurture.
 */

const H = 3600e3;
const D = 24 * H;
export type LeadStep = "tips1" | "tips2";

/** Which free-check follow-ups are due now. Pure, so it's unit-tested. */
export function dueLeadSteps(createdAt: number, now: number, sent: ReadonlySet<string>): LeadStep[] {
  const out: LeadStep[] = [];
  const age = now - createdAt;
  if (age >= D && age < 7 * D && !sent.has("tips1")) out.push("tips1");
  // tips2 waits for tips1 so a backlog never sends both at once.
  if (age >= 3 * D && age < 10 * D && sent.has("tips1") && !sent.has("tips2")) out.push("tips2");
  // Never more than one email per run per person.
  return out.slice(0, 1);
}

/**
 * Should the founder follow this free-check lead up by hand? Only for people who ticked the marketing box (the caller
 * filters on marketingConsent; people who only asked for a copy of their result are never emailed), who never got the
 * automatic tips (e.g. they ran the check before POSTAL_ADDRESS went live) and are now past the automatic window, so
 * the cron will never reach them. One hand follow-up per person ("hand" step), and not after 30 days.
 */
export function needsHandFollowUp(createdAt: number, now: number, sent: ReadonlySet<string>): boolean {
  const age = now - createdAt;
  return age >= 7 * D && age < 30 * D && !sent.has("tips1") && !sent.has("tips2") && !sent.has("hand");
}

/** Stable, non-reversible key so one person with several free checks gets each email once. */
export const emailKey = (email: string) => crypto.createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 20);

/** Every step this person has been sent, with when (the cron's clock, so ?now= test runs line up). */
async function sentLog(ek: string): Promise<Map<string, number>> {
  const db = await getDb();
  const rows = await db
    .select({ step: sql<string>`${schema.events.props}->>'step'`, at: sql<string | null>`${schema.events.props}->>'at'`, createdAt: schema.events.createdAt })
    .from(schema.events)
    .where(and(eq(schema.events.name, "nurture_sent"), sql`${schema.events.props}->>'ek' = ${ek}`));
  return new Map(rows.map((r) => [r.step, r.at ? Number(r.at) : new Date(r.createdAt).getTime()]));
}

async function sentSteps(ek: string) {
  return new Set((await sentLog(ek)).keys());
}

async function hasPaid(email: string) {
  const db = await getDb();
  const [o] = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(and(eq(schema.orders.status, "paid"), sql`lower(${schema.orders.metadata}->>'email') = ${email.trim().toLowerCase()}`))
    .limit(1);
  return !!o;
}

async function markSent(ek: string, step: string, reportId?: string | null, at = Date.now()) {
  await track("nurture_sent", { ek, step, at }, reportId ?? undefined);
}

type TeaserMetrics = {
  site?: { brandName?: string; category?: string };
  overall?: { mentionRate?: number; answersTotal?: number; promptsTotal?: number };
  brands?: { name: string; mentionRate: number; isTarget?: boolean }[];
  sources?: { share?: Record<string, number> };
  outreach?: unknown[];
};

const sign = env.FOUNDER_NAME;
/** "$49 one-time (early-buyer price: 7 left at $49, then $79)", from real sales only. */
const priceLine = (slots: Slots) => {
  const line = slotLine(slots.pro);
  return `${dollars(slots.pro.priceCents)} one-time${line ? ` (early-buyer price: ${line})` : ""}`;
};

export function leadEmail(step: LeadStep, r: { id: string; domain: string; accessToken: string; metrics: unknown }, now: number, slots: Slots = START_SLOTS) {
  const m = (r.metrics ?? {}) as TeaserMetrics;
  const brand = m.site?.brandName ?? r.domain;
  const category = m.site?.category ?? "your category";
  const total = m.overall?.answersTotal ?? 0;
  const mine = Math.round((m.overall?.mentionRate ?? 0) * total);
  const leader = (m.brands ?? []).filter((b) => !b.isTarget).sort((a, b) => b.mentionRate - a.mentionRate)[0];
  const results = `${appUrl}/t/${r.id}?t=${r.accessToken}`;
  const checkout = `${appUrl}/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, teaser: r.id, tt: r.accessToken })}`;
  const pages = m.outreach?.length ?? 0;

  if (step === "tips1")
    return {
      subject: `${brand}: what the quick check couldn't show you`,
      text: `Hi,\n\nYour quick check asked ChatGPT and Perplexity ${m.overall?.promptsTotal ?? 5} questions about ${category}. ${brand} came up in ${mine} of ${total} answers${leader ? `; ${leader.name} came up in ${Math.round(leader.mentionRate * total)}` : ""}.\n\nWhat it couldn't cover:\n- Gemini, Claude and Google's AI Overviews, where many buyers now see answers first\n- ${pages ? `the ${pages} pages` : "the pages"} AI reads before recommending ${leader?.name ?? "your competitors"}, and which ones leave you out\n- whether what AI says about ${brand} is actually true\n\nThe Pro Report covers all of it: 50 questions on 6 engines (ChatGPT, Gemini and Perplexity asked 3 times each), and a ranked fix plan with drafted copy. It's ${priceLine(slots)}, with a ${GUARANTEE.short}.\n\nSee a full sample first: ${appUrl}/sample\nGet yours: ${checkout}\n\nYour quick check: ${results}\n\n${sign}`,
    };
  if (step === "tips2") {
    const top = Object.entries(m.sources?.share ?? {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([t, v]) => `- ${SOURCE_LABELS[t as SourceType] ?? t}: ${Math.round(v * 100)}% of citations`)
      .join("\n");
    return {
      subject: `The pages AI trusts in ${category}`,
      text: `Hi,\n\nOne thing from your quick check worth acting on. When AI answered your buyers' questions, it leaned on these kinds of pages:\n\n${top || "- third-party lists, review sites and comparison pages"}\n\nThat's where the fastest wins usually are: getting onto the "best of" lists and review profiles AI already reads, rather than rewriting your own site.\n\nThe Pro Report lists every one of those pages by name, shows which competitors they mention, and drafts the pitch to get you added: ${checkout}\n\n${sign}`,
    };
  }
  throw new Error(`unknown step ${step satisfies never}`);
}

/** Free-check leads who opted in. */
async function runLeads(now: number, budget: { left: number }, slots: Slots) {
  const db = await getDb();
  const R = schema.reports;
  const leads = await db
    .select({ id: R.id, email: R.email, domain: R.domain, accessToken: R.accessToken, metrics: R.metrics, createdAt: R.createdAt })
    .from(R)
    .where(and(eq(R.kind, "teaser"), eq(R.status, "complete"), eq(R.marketingConsent, true), isNotNull(R.email), gte(R.createdAt, new Date(now - 30 * D))))
    .orderBy(desc(R.createdAt))
    .limit(500);
  const seen = new Set<string>();
  for (const r of leads) {
    if (budget.left <= 0) return;
    const ek = emailKey(r.email!);
    if (seen.has(ek)) continue; // newest free check per person only
    seen.add(ek);
    const log = await sentLog(ek);
    // A price-rise email (runPriceRise) keeps the usual one-email-a-day gap before tips go out.
    if ([...log].some(([k, t]) => k.startsWith("price_rise:") && now - t < PERSON_GAP_DAYS * D)) continue;
    const [step] = dueLeadSteps(r.createdAt.getTime(), now, new Set(log.keys()));
    if (!step) continue;
    if (await hasPaid(r.email!)) continue;
    const e = leadEmail(step, r, now, slots);
    if (await sendMarketing(r.email!, e.subject, e.text)) {
      await markSent(ek, step, r.id);
      budget.left--;
    }
  }
}

export type HandLead = { reportId: string; email: string; domain: string; createdAt: Date; resultsUrl: string };

/** Consented free-check leads the automatic tips never reached (see needsHandFollowUp), for the /admin list. */
export async function handFollowUpLeads(now: number): Promise<HandLead[]> {
  const db = await getDb();
  const R = schema.reports;
  const leads = await db
    .select({ id: R.id, email: R.email, domain: R.domain, accessToken: R.accessToken, createdAt: R.createdAt })
    .from(R)
    .where(and(eq(R.kind, "teaser"), eq(R.status, "complete"), eq(R.marketingConsent, true), isNotNull(R.email), gte(R.createdAt, new Date(now - 30 * D))))
    .orderBy(desc(R.createdAt))
    .limit(500);
  const seen = new Set<string>();
  const out: HandLead[] = [];
  for (const r of leads) {
    const ek = emailKey(r.email!);
    if (seen.has(ek)) continue; // newest free check per person only
    seen.add(ek);
    if (!needsHandFollowUp(r.createdAt.getTime(), now, await sentSteps(ek))) continue;
    if ((await hasPaid(r.email!)) || (await isOptedOut(r.email!))) continue;
    out.push({ reportId: r.id, email: r.email!, domain: r.domain, createdAt: r.createdAt, resultsUrl: `${appUrl}/t/${r.id}?t=${r.accessToken}` });
  }
  return out;
}

/** Record a hand follow-up so the lead leaves the /admin list and is never followed up twice. */
export async function markHandFollowUp(reportId: string) {
  const db = await getDb();
  const R = schema.reports;
  const [r] = await db.select({ email: R.email, consent: R.marketingConsent }).from(R).where(eq(R.id, reportId));
  if (!r?.email || !r.consent) return false;
  await markSent(emailKey(r.email), "hand", reportId);
  return true;
}

export type RerunStep = "rerun_open" | "rerun_mid" | "rerun_last";

/**
 * Which re-run reminder is due for a report this old (ms since delivery). Each goes once per report, only while the
 * re-run is unused, and only inside its own window, so a late cron never sends two close together:
 * open (day 7 to 21), mid (day 30 to 40), last (day 53 until the window closes on day 60). Pure, so it's unit-tested.
 */
export function dueRerunStep(age: number, sent: ReadonlySet<string>, used: boolean, fromDays = RERUN_FROM_DAYS): RerunStep | null {
  if (used || age >= RERUN_UNTIL_DAYS * D) return null;
  if (age >= 53 * D) return sent.has("rerun_last") ? null : "rerun_last";
  if (age >= 30 * D && age < 40 * D) return sent.has("rerun_mid") ? null : "rerun_mid";
  if (age >= fromDays * D && age < (fromDays + 14) * D) return sent.has("rerun_open") ? null : "rerun_open";
  return null;
}

const longDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/** Re-run reminder emails. Pure. They report real plan progress and the real closing date, nothing invented. */
export function rerunEmail(
  step: RerunStep,
  x: { brand: string; kind: string; done: number; total: number; reportUrl: string; planUrl: string; until: Date; now: number },
) {
  const what = x.kind === "pro" ? "free re-run" : "included re-run";
  const progress = `Your plan shows ${x.done} of ${x.total} task${x.total === 1 ? "" : "s"} done.`;
  const links = `Run it from your report (the button is at the top): ${x.reportUrl}#rerun\nYour action plan: ${x.planUrl}`;
  const close = longDay(x.until);
  if (step === "rerun_open")
    return {
      subject: `Your ${what} for ${x.brand} is open`,
      text: `Hi,\n\nYour ${what} for ${x.brand} is open. It asks the same questions on the same engines again and shows what changed, with small run-to-run noise called out as noise.\n\nIt's best run after you've shipped at least one fix. ${progress}\n\n${links}\n\nIt's open until ${close}. We'll remind you before it closes.\n\n${sign}`,
    };
  if (step === "rerun_mid")
    return {
      subject: `${x.brand}: your re-run is still unused`,
      text: `Hi,\n\nA reminder that your ${what} for ${x.brand} hasn't been used yet. ${progress} If you've shipped a fix, running it now shows whether AI answers have changed since your report.\n\n${links}\n\nIt's open until ${close}.\n\n${sign}`,
    };
  const days = Math.max(1, Math.ceil((x.until.getTime() - x.now) / D));
  return {
    subject: `Your re-run for ${x.brand} closes on ${close}`,
    text: `Hi,\n\nYour re-run closes on ${close} (${days} day${days === 1 ? "" : "s"} left). After that it can't be started. ${progress}\n\n${links}\n\n${sign}`,
  };
}

/** Plan progress for the buyer emails: ticked tasks out of the tasks the plan shows. */
function planProgress(row: typeof schema.reports.$inferSelect) {
  const tasks = gateReportPlan(toView(row)).filter((t) => !t.locked);
  const state = row.planState ?? {};
  return { done: tasks.filter((t) => state[t.id]).length, total: tasks.length };
}

const progressLine = (p: { done: number; total: number }) => `Your plan shows ${p.done} of ${p.total} task${p.total === 1 ? "" : "s"} done.`;

/* ------------------------------------------------------------------------------------------------------------------
 * Buyer lifecycle. Every report gets at most one email per cron run, and each person at most one per run. The newer
 * steps (day 21, paid re-run offers, the post-re-run ask, the weekly digest) also keep a 2-day gap after any other
 * email about the same report. All of it is decided by pickBuyerStep, which is pure and unit-tested.
 * ---------------------------------------------------------------------------------------------------------------- */

/** At most this many weekly digests per report. */
export const DIGEST_MAX = 6;
/** How long after delivery a report can get the weekly digest (day 7 to day 90). */
export const DIGEST_FROM_DAYS = 7;
export const DIGEST_UNTIL_DAYS = 90;

/** ISO 8601 week in UTC, e.g. "2026-W52" (weeks start on Monday; week 1 holds the year's first Thursday). Pure. */
export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - dow + 3);
  const year = new Date(thursday).getUTCFullYear();
  const week = 1 + Math.floor((thursday - Date.UTC(year, 0, 1)) / (7 * D));
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** The digest goes out on Mondays, 13:00–20:00 UTC (morning in the Americas, afternoon in Europe). Pure. */
export function digestHour(now: number): boolean {
  const d = new Date(now);
  return d.getUTCDay() === 1 && d.getUTCHours() >= 13 && d.getUTCHours() < 20;
}

/** What pickBuyerStep needs to know about one paid report. */
export type BuyerFacts = {
  id: string;
  kind: string;
  source: string | null;
  /** Agency or white-label report: never gets WhyThem's lifecycle emails. */
  agency: boolean;
  completedAt: number;
  /** Entitled to the included re-run (Pro, or a Snapshot with the add-on; never a re-run itself). */
  entitled: boolean;
  /** Has a re-run child that was started (an unpaid checkout draft doesn't count). */
  rerunChild: boolean;
  /** Has an upgrade (Snapshot → Pro) that was paid for. */
  upgraded: boolean;
  /** A newer report in its chain (re-run or upgrade) is complete: plan emails go to that one instead. */
  superseded: boolean;
  /** The first report of its re-run chain (itself when it isn't a re-run). */
  chainRoot: string;
  /** Open plan tasks (not counting the re-run task), and how many of them are overdue or due within 7 days. */
  plan: { open: number; due: number };
};

export type BuyerStepKind = "upgrade" | RerunStep | "feedback" | "day21" | "offer_expired" | "offer_again" | "postrerun" | "digest";
export type BuyerStep = { kind: BuyerStepKind; key: string };
/** Steps this person was sent, with when (ms). */
export type SentLog = ReadonlyMap<string, number>;

/** The newer buyer steps wait this long after any email to the same person (about any report). */
export const PERSON_GAP_DAYS = 1;

/** Is this sent step about report `id`? Keys look like "step:<id>" or "digest:<id>:<week>". */
const isAbout = (key: string, id: string) => key.endsWith(`:${id}`) || key.includes(`:${id}:`);

/**
 * Which buyer email (if any) is due for this report now. Pure, so every window and dedupe rule is unit-tested.
 *
 * - upgrade (day 2–7): a Snapshot that isn't a child and isn't upgraded.
 * - re-run reminders (day 7, 30, 53) while the included re-run is unused (dueRerunStep).
 * - feedback (day 3–14): original reports only. Re-run children get the post-re-run ask instead.
 * - day21 (day 21–28): a Snapshot that isn't a child and isn't upgraded.
 * - offer_expired (day 61–68): the included re-run closed unused. offer_again (30–37 days after a re-run completed).
 *   Never two re-run offers to one person within 7 days. Both go to the newest report in the chain only.
 * - postrerun (2–5 days after a re-run completed): once per chain.
 * - The newer steps (day21 onwards) keep a 2-day gap after any email about this report and a PERSON_GAP_DAYS gap
 *   after any email to this person at all.
 * - digest: Mondays 13–20 UTC, day 7–90, newest report in its chain, at least one open task overdue or due within
 *   7 days, at most DIGEST_MAX per report and one per person per week, never in an ISO week that already had
 *   another email about this report.
 */
export function pickBuyerStep(f: BuyerFacts, sent: SentLog, now: number): BuyerStep | null {
  if (f.agency) return null;
  const age = now - f.completedAt;
  const id = f.id;
  const child = f.source === "rerun" || f.source === "upgrade";
  const step = (kind: BuyerStepKind, key = `${kind}:${id}`): BuyerStep | null => (sent.has(key) ? null : { kind, key });
  const days = (from: number, until: number) => age >= from * D && age < until * D;

  // The original steps (same windows as before).
  if (f.kind === "snapshot" && !child && !f.upgraded && days(2, 7)) {
    const s = step("upgrade");
    if (s) return s;
  }
  if (f.entitled) {
    const mine = new Set([...sent.keys()].filter((k) => k.endsWith(`:${id}`)).map((k) => k.slice(0, k.indexOf(":"))));
    const rs = dueRerunStep(age, mine, f.rerunChild);
    if (rs) return { kind: rs, key: `${rs}:${id}` };
  }
  if (!child && f.kind !== "teaser" && days(3, 14)) {
    const s = step("feedback");
    if (s) return s;
  }

  // Newer steps: keep a 2-day gap after any other email about this report.
  const last = Math.max(0, ...[...sent].filter(([k]) => isAbout(k, id)).map(([, t]) => t));
  if (now - last < 2 * D) return null;
  // And a 1-day gap after any email to this person (about any report, or a checkout/lead email), so someone with
  // several reports doesn't get one of these in each hourly run.
  const lastAny = Math.max(0, ...sent.values());
  if (now - lastAny < PERSON_GAP_DAYS * D) return null;

  if (f.kind === "snapshot" && !child && !f.upgraded && days(21, 28)) {
    const s = step("day21");
    if (s) return s;
  }
  const offerThisWeek = [...sent].some(([k, t]) => k.startsWith("offer_") && now - t < 7 * D);
  if (!offerThisWeek && f.entitled && !f.rerunChild && !f.upgraded && days(RERUN_UNTIL_DAYS + 1, RERUN_UNTIL_DAYS + 8)) {
    const s = step("offer_expired");
    if (s) return s;
  }
  if (!offerThisWeek && f.source === "rerun" && !f.rerunChild && days(30, 37)) {
    const s = step("offer_again");
    if (s) return s;
  }
  if (f.source === "rerun" && days(2, 5)) {
    const s = step("postrerun", `postrerun:${f.chainRoot}`);
    if (s) return s;
  }
  if (digestHour(now) && !f.superseded && days(DIGEST_FROM_DAYS, DIGEST_UNTIL_DAYS) && f.plan.open > 0 && f.plan.due > 0) {
    const week = isoWeek(now);
    const count = [...sent.keys()].filter((k) => k.startsWith(`digest:${id}:`)).length;
    const otherThisWeek = [...sent].some(([k, t]) => isAbout(k, id) && !k.startsWith("digest:") && isoWeek(t) === week);
    // One digest per person per week, even with several reports (the newest report's goes first).
    const digestThisWeek = [...sent.keys()].some((k) => k.startsWith("digest:") && k.endsWith(`:${week}`));
    if (count < DIGEST_MAX && !otherThisWeek && !digestThisWeek) {
      const s = step("digest", `digest:${id}:${week}`);
      if (s) return s;
    }
  }
  return null;
}

/** The weekly plan digest. Pure. */
export function digestEmail(x: {
  brand: string;
  items: { title: string; due: Date; overdue: boolean; url: string }[];
  /** All open tasks overdue or due within 7 days (the email lists the first 3). */
  due: number;
  overdue: number;
  done: number;
  total: number;
  planUrl: string;
}) {
  const subject = `${x.brand}: ${x.due} plan task${x.due === 1 ? "" : "s"} this week${x.overdue ? ` (${x.overdue} overdue)` : ""}`;
  const list = x.items
    .map((t, i) => `${i + 1}. ${t.title}\n   ${t.overdue ? `Overdue: was due ${longDay(t.due)}` : `Due ${longDay(t.due)}`}\n   ${t.url}`)
    .join("\n\n");
  const more = x.due > x.items.length ? `\n\n${x.due - x.items.length} more due this week in your plan.` : "";
  return {
    subject,
    text: `Hi,\n\nHere's what's due on the ${x.brand} AI visibility plan this week. Each link opens the task with its how-to:\n\n${list}${more}\n\n${x.done} of ${x.total} done. Tick tasks off as you go; everyone on your team link sees the same progress.\n\nYour plan: ${x.planUrl}\n\nThis comes on Mondays while tasks are due, at most ${DIGEST_MAX} times per report, and stops when every task is done.\n\n${sign}`,
  };
}

/** Day 21 for a Snapshot: the Pro upgrade as the way to see what changed. Exact price from the credit and live slots. Pure. */
export function day21Email(x: {
  brand: string;
  /** How many questions the Snapshot asked. */
  questions: number;
  proQuestions?: number;
  creditCents: number;
  toPayCents: number;
  /** Today's Pro price, and the live slot line for it ("7 left at $49, then $79"). */
  proCents: number;
  slotLine: string | null;
  done: number;
  total: number;
  upgradeUrl: string;
  planUrl: string;
  /** The Snapshot's own included re-run, when it has one and it's still open. */
  rerun?: { until: Date; url: string } | null;
}) {
  const more = Math.max(0, (x.proQuestions ?? 50) - x.questions);
  const slot = x.slotLine ? ` (${x.slotLine})` : "";
  const price =
    x.creditCents > 0
      ? `Your ${dollars(x.creditCents)} counts toward it, so the upgrade is ${dollars(x.toPayCents)}. Today's Pro price is ${dollars(x.proCents)}${slot}.`
      : `Pro is ${dollars(x.toPayCents)} today${slot}.`;
  return {
    subject: `${x.brand}, 3 weeks on: see what changed`,
    text: `Hi,\n\nIt's been 3 weeks since your Snapshot for ${x.brand}. ${progressLine(x)}\n\nIf you've shipped any of it, the Pro Report shows whether it moved anything. Pro asks your Snapshot's ${x.questions} questions again${more ? ` plus ${more} more` : ""}, and shows what changed since your Snapshot on the questions both asked. It also names the pages AI reads before recommending your competitors (with drafted pitches), fact-checks what AI says about ${x.brand}, and includes a re-run of its own.\n\n${price}\n\nUpgrade: ${x.upgradeUrl}\n\n${x.rerun ? `Prefer to re-check the same ${x.questions} questions only? Your included re-run is open until ${longDay(x.rerun.until)}: ${x.rerun.url}\n\n` : ""}Your plan: ${x.planUrl}\n\n${sign}`,
  };
}

/** Paid re-run offers (contract 1 URL, newest report in the chain). Pure. */
export function rerunOfferEmail(
  step: "offer_expired" | "offer_again",
  x: { brand: string; date: Date; priceCents: number; questions: number; checkoutUrl: string; done: number; total: number; last?: string | null },
) {
  const price = dollars(x.priceCents);
  if (step === "offer_expired")
    return {
      subject: `${x.brand}: your included re-run closed on ${longDay(x.date)}. You can still run one: ${price}`,
      text: `Hi,\n\nYour included re-run for ${x.brand} closed on ${longDay(x.date)} without being used. You can still run one: ${price}, one-time. It asks the same ${x.questions} questions on the same engines again and compares the answers with your report, with small run-to-run noise called out as noise.\n\n${progressLine(x)} A re-run is most useful once at least one fix has shipped.\n\nRun a re-run: ${x.checkoutUrl}\n\n${sign}`,
    };
  return {
    subject: `${x.brand}: check again? ${price}, compared with your ${longDay(x.date)} re-run`,
    text: `Hi,\n\nIt's been a month since your ${longDay(x.date)} re-run for ${x.brand}${x.last ? ` (${x.last})` : ""}. If you've shipped more since, another re-run shows whether AI answers have moved: the same ${x.questions} questions on the same engines, compared with that re-run. ${price}, one-time.\n\n${progressLine(x)}\n\nCheck again: ${x.checkoutUrl}\n\nNothing new shipped yet? Then it's worth waiting: a re-run only shows change once there is some.\n\n${sign}`,
  };
}

/**
 * Did this comparison find clear gains? A clear overall gain counts; otherwise only engine gains with no clear drop
 * anywhere (overall or on any engine). Mixed results ("gains on Perplexity, drops on ChatGPT") get the neutral ask,
 * so they're never framed as a success. Pure.
 */
export function clearGains(c: Pick<Comparison, "overall" | "perEngine">): boolean {
  if (c.overall.clear) return c.overall.points > 0;
  const engines = Object.values(c.perEngine);
  return engines.some((x) => x.clear && x.points > 0) && !engines.some((x) => x.clear && x.points < 0);
}

/** 2–5 days after a re-run: a testimonial ask that matches the verdict, plus the referral link. Pure. */
export function postRerunEmail(x: { brand: string; headline: string; verdict: string; gains: boolean; reportUrl: string; referUrl: string | null }) {
  const quote = "We only quote you with your OK: say if we may use your first name and company. We never publish anything otherwise.";
  const refer = x.referUrl
    ? `\n\nIf the report has been useful, you can give a friend 20% off their first report. Once they've kept it past the 7-day refund window, you get a free re-run: ${x.referUrl}`
    : "";
  const links = `Your re-run: ${x.reportUrl}#changes`;
  if (x.gains)
    return {
      subject: `${x.brand}: ${x.headline}. What did you change?`,
      text: `Hi,\n\nLooks like ${x.headline} for ${x.brand}. Would you tell us in a sentence what you changed? Just hit reply.\n\n${x.verdict}\n\n${quote}${refer}\n\n${links}\n\n${sign}`,
    };
  const drop = /drop/.test(x.headline) && !/no clear change/.test(x.headline);
  return {
    subject: `${x.brand}: ${x.headline}. Did the report still help?`,
    text: `Hi,\n\nYour re-run for ${x.brand} showed ${x.headline}. ${drop ? "Moves between runs are common, and the report shows which questions moved." : "No clear change yet is common at this stage: new pages and listings take weeks to reach AI answers."} Did the report still help? A one-line reply, good or bad, helps a lot.\n\n${x.verdict}\n\n${quote}${refer}\n\n${links}\n\n${sign}`,
  };
}

/** Friend referrals are on unless FRIEND_REFERRALS=off (WS1's kill switch; read here without importing WS1 code). */
const referralsOn = () => process.env.FRIEND_REFERRALS !== "off";

type ReportRow = typeof schema.reports.$inferSelect;
const questionCount = (r: ReportRow) => {
  const m = r.metrics as { overall?: { promptsTotal?: number }; prompts?: unknown[] } | null;
  return m?.overall?.promptsTotal || m?.prompts?.length || (r.kind === "pro" ? 50 : 30);
};

/** Gather what pickBuyerStep needs (children, chain root, plan due counts). */
async function buyerFacts(r: ReportRow, addons: string[] | null, now: number): Promise<BuyerFacts> {
  const db = await getDb();
  const R = schema.reports;
  const kids = await db.select({ source: R.source, status: R.status }).from(R).where(eq(R.parentReportId, r.id));
  // A paid re-run starts as an unpaid draft (awaiting_payment) until the checkout completes: that isn't a re-run yet.
  const started = (k: { status: string }) => k.status !== "awaiting_payment";
  let chainRoot = r.id;
  let cur: { id: string; source: string | null; parentReportId: string | null } = r;
  for (let i = 0; i < 20 && cur.source === "rerun" && cur.parentReportId; i++) {
    const [p] = await db.select({ id: R.id, source: R.source, parentReportId: R.parentReportId }).from(R).where(eq(R.id, cur.parentReportId));
    if (!p) break;
    chainRoot = p.id;
    cur = p;
  }
  let plan = { open: 0, due: 0 };
  if (digestHour(now)) {
    const tasks = gateReportPlan(toView(r)).filter((t) => !t.locked);
    const state = r.planState ?? {};
    plan = { open: tasks.filter((t) => !state[t.id]).length, due: weekTasks(tasks, state, now).length };
  }
  return {
    id: r.id,
    kind: r.kind,
    source: r.source,
    agency: !!r.agencyId || !!r.whiteLabel,
    completedAt: r.completedAt!.getTime(),
    entitled: rerunEntitled(r, addons),
    rerunChild: kids.some((k) => k.source === "rerun" && started(k)),
    upgraded: kids.some((k) => k.source === "upgrade" && !["awaiting_payment", "draft", "failed"].includes(k.status)),
    superseded: kids.some((k) => (k.source === "rerun" || k.source === "upgrade") && k.status === "complete"),
    chainRoot,
    plan,
  };
}

/** Write the email for a chosen step. Null when there's nothing honest to say (e.g. no comparison data). */
async function buyerEmail(step: BuyerStep, r: ReportRow, now: number, slots: Slots): Promise<{ subject: string; text: string } | null> {
  const db = await getDb();
  const R = schema.reports;
  const brand = (r.metrics as TeaserMetrics | null)?.site?.brandName ?? r.domain;
  const reportLink = `${appUrl}/r/${r.id}?t=${r.accessToken}`;
  const planUrl = `${appUrl}/p/${r.id}?t=${r.accessToken}`;
  const rerunCheckout = `${appUrl}/checkout?${new URLSearchParams({ tier: "rerun", rerunOf: r.id, rt: r.accessToken })}`;
  const compareWithParent = async () => {
    if (!r.parentReportId) return null;
    const [prev] = await db.select({ metrics: R.metrics }).from(R).where(eq(R.id, r.parentReportId));
    if (!prev?.metrics || !r.metrics) return null;
    const c = compareRuns({ metrics: prev.metrics as RunLike["metrics"] }, { metrics: r.metrics as RunLike["metrics"] });
    return c.overall.before.n > 0 && c.overall.now.n > 0 ? c : null;
  };
  switch (step.kind) {
    case "upgrade": {
      const link = `${appUrl}/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, upgrade: r.id, ut: r.accessToken })}`;
      const credit = await upgradeCreditCents(r, slots.pro.priceCents);
      const toPay = slots.pro.priceCents - credit;
      return {
        subject: `Upgrade ${brand}'s Snapshot to Pro for ${dollars(toPay)}`,
        text: `Hi,\n\nThanks again for getting the Snapshot for ${brand}. If you want the next layer, your ${dollars(credit)} counts toward the Pro Report, so it's ${dollars(toPay)} to upgrade at today's price (Pro goes up $30 after every 10 Pro Reports sold).\n\nPro adds: 50 questions and a 6th engine, with ChatGPT, Gemini and Perplexity asked 3 times each; the named list of pages AI reads, with drafted pitches; a fact-check of what AI says about you; a fix kit (comparison page, FAQ, facts page, 4-week content plan); and a free re-run to prove the fixes worked.\n\nUpgrade: ${link}\n\n${sign}`,
      };
    }
    case "rerun_open":
    case "rerun_mid":
    case "rerun_last": {
      const { until } = rerunWindow(r.completedAt!);
      return rerunEmail(step.kind, { brand, kind: r.kind, ...planProgress(r), reportUrl: reportLink, planUrl, until, now });
    }
    case "feedback":
      return {
        subject: `Was the ${brand} report useful?`,
        text: `Hi,\n\nQuick one: was your AI visibility report useful? Just hit reply with a sentence or two, good or bad. I read every reply.\n\nIf you're happy for us to quote you on the site (first name and company), say so. We never publish anything without your OK.\n\nAnd if it wasn't useful, tell me why: ${GUARANTEE.long}\n\nYour report: ${reportLink}\n\n${sign}`,
      };
    case "day21": {
      const credit = await upgradeCreditCents(r, slots.pro.priceCents);
      const [o] = r.orderId ? await db.select({ addons: schema.orders.addons }).from(schema.orders).where(eq(schema.orders.id, r.orderId)) : [];
      const w = rerunWindow(r.completedAt!);
      const [kid] = await db.select({ id: R.id }).from(R).where(and(eq(R.parentReportId, r.id), eq(R.source, "rerun"))).limit(1);
      const rerunOpen = rerunEntitled(r, o?.addons) && !kid && now >= w.from.getTime() && now < w.until.getTime();
      return day21Email({
        brand,
        questions: questionCount(r),
        proQuestions: 50,
        creditCents: credit,
        toPayCents: slots.pro.priceCents - credit,
        proCents: slots.pro.priceCents,
        slotLine: slotLine(slots.pro),
        ...planProgress(r),
        upgradeUrl: `${appUrl}/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, upgrade: r.id, ut: r.accessToken })}`,
        planUrl,
        rerun: rerunOpen ? { until: w.until, url: `${reportLink}#rerun` } : null,
      });
    }
    case "offer_expired":
      return rerunOfferEmail("offer_expired", { brand, date: rerunWindow(r.completedAt!).until, priceCents: TIERS.rerun.priceCents, questions: questionCount(r), checkoutUrl: rerunCheckout, ...planProgress(r) });
    case "offer_again": {
      const c = await compareWithParent();
      return rerunOfferEmail("offer_again", { brand, date: r.completedAt!, priceCents: TIERS.rerun.priceCents, questions: questionCount(r), checkoutUrl: rerunCheckout, ...planProgress(r), last: c ? `it showed ${c.headline}` : null });
    }
    case "postrerun": {
      const c = await compareWithParent();
      if (!c) return null;
      const referUrl = referralsOn() ? `${appUrl}/refer?${new URLSearchParams({ r: r.id, t: r.accessToken })}` : null;
      return postRerunEmail({ brand, headline: c.headline, verdict: c.verdict, gains: clearGains(c), reportUrl: reportLink, referUrl });
    }
    case "digest": {
      const tasks = gateReportPlan(toView(r)).filter((t) => !t.locked);
      const state = r.planState ?? {};
      const week = weekTasks(tasks, state, now);
      if (!week.length) return null;
      return digestEmail({
        brand,
        items: week.slice(0, 3).map((t) => ({ title: t.title, due: t.due, overdue: t.overdue, url: `${planUrl}#${taskAnchor(t.id)}` })),
        due: week.length,
        overdue: week.filter((t) => t.overdue).length,
        done: tasks.filter((t) => state[t.id]).length,
        total: tasks.length,
        planUrl,
      });
    }
  }
}

/**
 * Paid buyers (day 2 to 90 after delivery): the steps in pickBuyerStep, once each. Agency and white-label reports
 * never get them.
 */
async function runBuyers(now: number, budget: { left: number }, slots: Slots) {
  const db = await getDb();
  const R = schema.reports;
  const O = schema.orders;
  const rows = await db
    .select({ r: R, addons: O.addons })
    .from(R)
    .innerJoin(O, eq(O.id, R.orderId))
    .where(
      and(
        inArray(O.status, isProd ? ["paid"] : ["paid", "dev_unpaid"]),
        eq(R.status, "complete"),
        isNotNull(R.email),
        isNotNull(R.completedAt),
        isNull(R.agencyId),
        gte(R.completedAt, new Date(now - DIGEST_UNTIL_DAYS * D)),
        lte(R.completedAt, new Date(now - 2 * D)),
      ),
    )
    .orderBy(desc(R.completedAt))
    .limit(1000);
  const emailed = new Set<string>();
  for (const { r, addons } of rows) {
    if (budget.left <= 0) return;
    const ek = emailKey(r.email!);
    if (emailed.has(ek)) continue; // one email per person per run
    const step = pickBuyerStep(await buyerFacts(r, addons, now), await sentLog(ek), now);
    if (!step) continue;
    const mail = await buyerEmail(step, r, now, slots);
    if (!mail) continue;
    if (await sendMarketing(r.email!, mail.subject, mail.text)) {
      await markSent(ek, step.key, r.id, now);
      emailed.add(ek);
      budget.left--;
    }
  }
}

const ladderTierOf = (tier: string): LadderTier | null => (tier === "snapshot" || tier === "pro" || tier === "dfy" ? tier : null);

/** "January 22", in UTC (Stripe's recovery links expire at a UTC timestamp). */
const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/**
 * Checkout-recovery emails. Pure, so the wording is unit-tested: no invented deadlines (Stripe's recovery link lasts
 * 30 days and we say until when), and a price note only when it's true: the saved checkout keeps the price the buyer
 * started with, so we mention it only once new orders really cost more.
 */
export function recoveryEmail(
  step: 1 | 2,
  a: { what: string; url: string; expiresAt?: number | null; tier: string; amountCents: number; addons?: string[] | null },
  slots: Slots = START_SLOTS,
) {
  const until = a.expiresAt ? ` The link works until ${day(a.expiresAt)}.` : "";
  const lt = ladderTierOf(a.tier);
  // What they were quoted for the product itself (the re-run add-on is a fixed price on top).
  const held = a.amountCents - (a.addons?.includes("rerun") ? TIERS.rerun.priceCents : 0);
  const now = lt ? slots[lt].priceCents : 0;
  // Agency packs and done-for-you have their own refund terms (/legal/refunds): never promise them the general guarantee.
  const guarantee = a.tier.startsWith("agency") ? GUARANTEE.agency : a.tier === "dfy" ? GUARANTEE.dfy : GUARANTEE.long;
  const priceNote = lt && now > held ? `\n\nPrices have gone up since you started (${dollars(now)} for new orders), but your saved checkout keeps the ${dollars(held)} price you were quoted.` : "";
  if (step === 1)
    return {
      subject: `Your ${a.what} is saved`,
      text: `Hi,\n\nYou started checkout for the ${a.what} but didn't finish. Everything you set up is saved. Pick up where you left off: ${a.url}${until}${priceNote}\n\nIf something went wrong or you had a question, just reply.\n\n${guarantee}\n\n${sign}`,
    };
  return {
    subject: "Your saved WhyThem checkout is still here",
    text: `Hi,\n\nOne last note from me, then I'll stop: your saved checkout for the ${a.what} is still here if you want it: ${a.url}${until}${priceNote}\n\nIf you decided against it, no problem. A one-line reply telling me why helps me a lot.\n\n${guarantee}\n\n${sign}`,
  };
}

/**
 * Abandoned checkouts: Stripe sessions expire after 2h; if the buyer ticked the follow-up box, send Stripe's recovery
 * link once, then one reminder 24h later. Polls Stripe, so it works without extra webhook configuration.
 */
async function runRecovery(now: number, budget: { left: number }, slots: Slots) {
  const s = stripe();
  if (!s) return;
  const db = await getDb();
  const O = schema.orders;
  const pending = await db
    .select()
    .from(O)
    .where(and(eq(O.status, "pending"), isNotNull(O.stripeCheckoutSessionId), gte(O.createdAt, new Date(now - 4 * D)), lte(O.createdAt, new Date(now - H))))
    .limit(100);
  for (const o of pending) {
    if (budget.left <= 0) return;
    const meta = (o.metadata ?? {}) as {
      email?: string;
      domain?: string;
      consent?: boolean;
      recovery?: { url?: string; expiresAt?: number | null; firstAt?: number; secondAt?: number };
    };
    if (!meta.consent || !meta.email) continue;
    if (meta.recovery?.secondAt) continue;
    if (await hasPaid(meta.email)) continue;
    let rec = meta.recovery ?? {};
    const what = o.tier.startsWith("agency") ? "agency pack" : o.tier === "dfy" ? "done-for-you order" : `report for ${meta.domain ?? "your site"}`;
    // What the buyer was quoted before any friend discount or upgrade credit, so the "prices went up" check compares like with like.
    const order = { what, tier: o.tier, amountCents: quotedProductCents(o as { amountCents: number; addons?: string[] | null; metadata?: unknown }, TIERS.rerun.priceCents), addons: [] as string[] };
    if (!rec.firstAt) {
      const session = await s.checkout.sessions.retrieve(o.stripeCheckoutSessionId!).catch(() => null);
      if (!session || session.status !== "expired") continue;
      const url = session.after_expiration?.recovery?.url;
      if (!url) continue;
      const exp = session.after_expiration?.recovery?.expires_at;
      const expiresAt = exp ? exp * 1000 : null;
      const e = recoveryEmail(1, { ...order, url, expiresAt }, slots);
      if (!(await sendMarketing(meta.email, e.subject, e.text))) continue;
      rec = { url, expiresAt, firstAt: now };
    } else if (now - rec.firstAt >= D && rec.url) {
      // Never remind about a link that no longer works.
      if (rec.expiresAt && rec.expiresAt <= now) continue;
      const e = recoveryEmail(2, { ...order, url: rec.url, expiresAt: rec.expiresAt }, slots);
      if (!(await sendMarketing(meta.email, e.subject, e.text))) continue;
      rec = { ...rec, secondAt: now };
    } else continue;
    await db.update(O).set({ metadata: { ...meta, recovery: rec } }).where(eq(O.id, o.id));
    await track("nurture_sent", { ek: emailKey(meta.email), step: rec.secondAt ? "recovery2" : "recovery1" });
    budget.left--;
  }
}

/* ------------------------------------------------------------------------------------------------------------------
 * Price-rise email. At most ONE per person, ever, and one price-rise hold per free check. When a product's early-buyer
 * price went up within the last RISE_FRESH_MS, after the lead's free check and above the price it showed them, and they
 * weren't covered by a hold at or below the price before the rise (when it happened, or now), they get one email: the real old and new
 * price, when and why it moved, and one 48-hour hold (key PRICE_RISE_HOLD) at the prices from just before that rise,
 * stored on their free check before the email goes out, so the link in it charges that. Opted-in leads only, from a day
 * after their check (so never on the heels of the result email) until 14 days after it, never after they've bought,
 * and never within a day of another email to them (PERSON_GAP_DAYS).
 * ---------------------------------------------------------------------------------------------------------------- */

export const PRICE_RISE_DAYS = 14;
/** A rise is news for this long; older rises get no email. */
export const RISE_FRESH_MS = 48 * H;
/** The one price-rise hold a free check can get (addHold stores one per key). */
export const PRICE_RISE_HOLD = "price_rise_hold";
const RISE_TIERS: HeldTier[] = ["pro", "snapshot"];
const RISE_NAMES: Record<HeldTier, string> = { pro: "Pro Report", snapshot: "Snapshot" };

/** "price_rise:pro:1": the sent-log key, by where the new price sits on the ladder (0 = the starting price). Pure. */
export const priceRiseKey = (tier: HeldTier, priceCents: number) => `price_rise:${tier}:${Math.round((priceCents - LADDER.start[tier]) / LADDER.STEP_CENTS)}`;

export type DueRise = { rise: PriceRiseEvent & { tier: HeldTier }; key: string; seenCents: number };

/**
 * Which price-rise email is due for this lead now, or null. Pro first; for a product that rose more than once, the
 * newest rise. Pure, so every rule is unit-tested.
 * - `seen`: the prices the lead's free check showed (its check hold, else the prices when it was created).
 * - `checkedAt`: when they ran it (the check's own createdAt, never a reused check's copied completedAt).
 */
export function duePriceRise(x: { rises: readonly PriceRiseEvent[]; seen: Record<HeldTier, number>; checkedAt: number; config: unknown; sent: SentLog; now: number }): DueRise | null {
  const { now, checkedAt, sent } = x;
  if (now - checkedAt < PERSON_GAP_DAYS * D || now - checkedAt >= PRICE_RISE_DAYS * D) return null;
  if ([...sent.keys()].some((k) => k.startsWith("price_rise"))) return null;
  if (holdsOf(x.config).some((h) => h.key === PRICE_RISE_HOLD)) return null;
  if (now - Math.max(0, ...sent.values()) < PERSON_GAP_DAYS * D) return null;
  const active = activeHold(x.config, now);
  for (const tier of RISE_TIERS) {
    const r = x.rises
      .filter((e) => e.tier === tier && e.at > checkedAt && e.at <= now && now - e.at < RISE_FRESH_MS && e.toCents > x.seen[tier])
      .sort((p, q) => q.at - p.at)[0];
    if (!r) continue;
    // Covered by a hold at or below the price before this rise, now or when it happened (e.g. the check's own 48-hour
    // hold): no email, so a hold never turns into a second one at the same price once it runs out.
    if (active && active.cents[tier] <= r.fromCents) continue;
    if (holdsOf(x.config).some((h) => Date.parse(h.heldAt) <= r.at && r.at < Date.parse(h.expiresAt) && h.cents[tier] <= r.fromCents)) continue;
    return { rise: { ...r, tier }, key: priceRiseKey(tier, r.toCents), seenCents: x.seen[tier] };
  }
  return null;
}

/** The hold the email offers: the prices from just before the rise (never above a hold the lead still has). Pure. */
export function priceRiseHold(d: DueRise, config: unknown, now: number): PriceHold {
  const a = activeHold(config, now);
  const c = (t: HeldTier) => Math.min(d.rise.before[t], a?.cents[t] ?? Infinity);
  return newHold(PRICE_RISE_HOLD, { snapshot: c("snapshot"), pro: c("pro") }, now);
}

/** Why the price moved, from the real reason. Pure. */
function riseReason(d: DueRise) {
  const { rise } = d;
  if (rise.reason === "guard") {
    return `The Snapshot always costs at least $${LADDER.STEP_CENTS / 100} less than the Pro Report, so it had been held at ${dollars(rise.fromCents)}; the Pro Report's price went up, so the Snapshot's did too.`;
  }
  return `Every ${LADDER.PER_SLOT} reports sold in real paid orders move a price up one step (a license counts as its number of reports, so one order can fill a step), and the ${dollars(rise.fromCents)} step had filled.`;
}

/** The email. Pure: the real old and new price, when and why it moved, and the stored hold's real expiry. */
export function priceRiseEmail(d: DueRise, hold: PriceHold, x: { domain: string; resultsUrl: string; checkoutUrl: string }) {
  const name = RISE_NAMES[d.rise.tier];
  const seen = d.seenCents < d.rise.fromCents ? ` (Your free check on ${x.domain} showed ${dollars(d.seenCents)}.)` : "";
  return {
    subject: `The ${name} price went up to ${dollars(d.rise.toCents)} (yours is held for 48 hours)`,
    text: `Hi,\n\nThe ${name} went from ${dollars(d.rise.fromCents)} to ${dollars(d.rise.toCents)} for new orders on ${holdUntilUtc(new Date(d.rise.at).toISOString())}. ${riseReason(d)}${seen}\n\nI've held the prices from just before that rise for you: ${holdPrices(hold.cents)} until ${holdUntilUtc(hold.expiresAt)}. Check out from this link and the held price is applied automatically:\n${x.checkoutUrl}\n\nYour free check: ${x.resultsUrl}\n\nIf it's not for you, just ignore this. This is the only price email you'll get from me.\n\n${sign}`,
  };
}

async function runPriceRise(now: number, budget: { left: number }) {
  const rises = (await recentRises(new Date(now - RISE_FRESH_MS))).filter((e) => e.tier !== "dfy");
  if (!rises.length) return;
  const db = await getDb();
  const R = schema.reports;
  const leads = await db
    .select({ id: R.id, email: R.email, domain: R.domain, accessToken: R.accessToken, config: R.config, createdAt: R.createdAt })
    .from(R)
    .where(
      and(
        eq(R.kind, "teaser"),
        eq(R.status, "complete"),
        eq(R.marketingConsent, true),
        isNotNull(R.email),
        isNull(R.agencyId),
        isNull(R.whiteLabel),
        gte(R.createdAt, new Date(now - PRICE_RISE_DAYS * D)),
        // The old opt-in promised two tips emails only; a price-rise email needs the wording that covers price changes.
        gte(sql`coalesce(${R.consentAt}, ${R.createdAt})`, new Date(PRODUCT_NEWS_CONSENT_SINCE)),
      ),
    )
    .orderBy(desc(R.createdAt))
    .limit(500);
  const people = new Set<string>();
  for (const r of leads) {
    if (budget.left <= 0) return;
    const ek = emailKey(r.email!);
    if (people.has(ek)) continue; // newest free check per person only
    people.add(ek);
    const checkedAt = r.createdAt.getTime();
    // Cheap test first: any fresh rise since this check?
    if (!rises.some((e) => e.at > checkedAt)) continue;
    // What the check showed: its own hold (the prices when it finished), else the prices when it was created.
    const checkHold = holdsOf(r.config).find((h) => h.key === CHECK_HOLD);
    const seen = checkHold ? { ...checkHold.cents } : await slotsAt(r.createdAt).then((s) => ({ snapshot: s.snapshot.priceCents, pro: s.pro.priceCents }));
    const due = duePriceRise({ rises, seen, checkedAt, config: r.config, sent: await sentLog(ek), now });
    if (!due) continue;
    if (await hasPaid(r.email!)) continue;
    // The hold is stored first, so the email never promises one that doesn't exist. A failed send leaves a harmless
    // hold and no second email (the stored hold rules this check out next time).
    const want = priceRiseHold(due, r.config, now);
    const hold = await addHold(r.id, want);
    if (!hold || hold.heldAt !== want.heldAt) continue; // another run stored one first and sends the email
    const mail = priceRiseEmail(due, hold, {
      domain: r.domain,
      resultsUrl: `${appUrl}/t/${r.id}?t=${r.accessToken}`,
      checkoutUrl: `${appUrl}/checkout?${new URLSearchParams({ tier: due.rise.tier, domain: r.domain, teaser: r.id, tt: r.accessToken })}`,
    });
    if (await sendMarketing(r.email!, mail.subject, mail.text)) {
      await markSent(ek, due.key, r.id, now);
      budget.left--;
    }
  }
}

/** One cron run: at most `max` emails, recovery first (warmest), then price rises, leads, buyers. */
export async function runNurture(now = Date.now(), max = 40) {
  const budget = { left: max };
  const slots = await getSlots();
  await runRecovery(now, budget, slots);
  await runPriceRise(now, budget);
  await runLeads(now, budget, slots);
  await runBuyers(now, budget, slots);
  return { sent: max - budget.left };
}
