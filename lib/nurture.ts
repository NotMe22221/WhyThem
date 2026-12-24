import "server-only";
import crypto from "node:crypto";
import { and, desc, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, env, isProd } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { track } from "@/lib/reports";
import { isOptedOut, sendMarketing } from "@/lib/email";
import { START_SLOTS, dollars, slotLine, type LadderTier, type Slots } from "@/lib/ladder";
import { getSlots } from "@/lib/slots";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import { upgradeCreditCents } from "@/lib/upgrade";
import { GUARANTEE } from "@/lib/guarantee";
import { TIERS } from "@/lib/pipeline/presets";
import { RERUN_FROM_DAYS, RERUN_UNTIL_DAYS, rerunEntitled, rerunWindow } from "@/lib/rerun";
import { gateReportPlan } from "@/lib/plan-free";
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

async function sentSteps(ek: string) {
  const db = await getDb();
  const rows = await db
    .select({ step: sql<string>`${schema.events.props}->>'step'` })
    .from(schema.events)
    .where(and(eq(schema.events.name, "nurture_sent"), sql`${schema.events.props}->>'ek' = ${ek}`));
  return new Set(rows.map((r) => r.step));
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

async function markSent(ek: string, step: string, reportId?: string | null) {
  await track("nurture_sent", { ek, step }, reportId ?? undefined);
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
    const [step] = dueLeadSteps(r.createdAt.getTime(), now, await sentSteps(ek));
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

/** Plan progress for the re-run emails: ticked tasks out of the tasks the plan shows. */
function planProgress(row: typeof schema.reports.$inferSelect) {
  const tasks = gateReportPlan(toView(row)).filter((t) => !t.locked);
  const state = row.planState ?? {};
  return { done: tasks.filter((t) => state[t.id]).length, total: tasks.length };
}

/**
 * Buyers: a Snapshot→Pro upgrade offer (day 2–7), a feedback/testimonial ask (day 3–14) and the re-run reminders
 * (day 7, 30 and 53, while the re-run is unused). Once each. Re-run and upgrade children never get the upgrade offer
 * or a second feedback ask.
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
        gte(R.completedAt, new Date(now - RERUN_UNTIL_DAYS * D)),
        lte(R.completedAt, new Date(now - 2 * D)),
      ),
    )
    .limit(500);
  for (const { r, addons } of rows) {
    if (budget.left <= 0) return;
    const ek = emailKey(r.email!);
    const sent = await sentSteps(ek);
    const age = now - r.completedAt!.getTime();
    const brand = (r.metrics as TeaserMetrics | null)?.site?.brandName ?? r.domain;
    const reportLink = `${appUrl}/r/${r.id}?t=${r.accessToken}`;
    const child = r.source === "rerun" || r.source === "upgrade";
    let step: string | null = null;
    let mail: { subject: string; text: string } | null = null;
    const upStep = `upgrade:${r.id}`;
    const fbStep = `feedback:${r.id}`;
    if (r.kind === "snapshot" && !child && !r.agencyId && age < 7 * D && !sent.has(upStep)) {
      const [done] = await db.select({ id: R.id }).from(R).where(and(eq(R.parentReportId, r.id), eq(R.source, "upgrade"))).limit(1);
      if (!done) {
        step = upStep;
        const link = `${appUrl}/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, upgrade: r.id, ut: r.accessToken })}`;
        const credit = await upgradeCreditCents(r, slots.pro.priceCents);
        const toPay = slots.pro.priceCents - credit;
        mail = {
          subject: `Upgrade ${brand}'s Snapshot to Pro for ${dollars(toPay)}`,
          text: `Hi,\n\nThanks again for getting the Snapshot for ${brand}. If you want the next layer, your ${dollars(credit)} counts toward the Pro Report, so it's ${dollars(toPay)} to upgrade at today's price (Pro goes up $30 after every 10 sales).\n\nPro adds: 50 questions and a 6th engine, with ChatGPT, Gemini and Perplexity asked 3 times each; the named list of pages AI reads, with drafted pitches; a fact-check of what AI says about you; a fix kit (comparison page, FAQ, facts page, 4-week content plan); and a free re-run to prove the fixes worked.\n\nUpgrade: ${link}\n\n${sign}`,
        };
      }
    }
    if (!step && rerunEntitled(r, addons)) {
      const [used] = await db.select({ id: R.id }).from(R).where(and(eq(R.parentReportId, r.id), eq(R.source, "rerun"))).limit(1);
      const mine = new Set([...sent].filter((x) => x.endsWith(`:${r.id}`)).map((x) => x.slice(0, x.indexOf(":"))));
      const rs = dueRerunStep(age, mine, !!used);
      if (rs) {
        step = `${rs}:${r.id}`;
        const { until } = rerunWindow(r.completedAt!);
        mail = rerunEmail(rs, { brand, kind: r.kind, ...planProgress(r), reportUrl: reportLink, planUrl: `${appUrl}/p/${r.id}?t=${r.accessToken}`, until, now });
      }
    }
    if (!step && !child && r.kind !== "teaser" && age >= 3 * D && age < 14 * D && !sent.has(fbStep)) {
      step = fbStep;
      mail = {
        subject: `Was the ${brand} report useful?`,
        text: `Hi,\n\nQuick one: was your AI visibility report useful? Just hit reply with a sentence or two, good or bad. I read every reply.\n\nIf you're happy for us to quote you on the site (first name and company), say so. We never publish anything without your OK.\n\nAnd if it wasn't useful, tell me why: ${GUARANTEE.long}\n\nYour report: ${reportLink}\n\n${sign}`,
      };
    }
    if (!step || !mail) continue;
    if (await sendMarketing(r.email!, mail.subject, mail.text)) {
      await markSent(ek, step, r.id);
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
    const order = { what, tier: o.tier, amountCents: o.amountCents, addons: o.addons as string[] | null };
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

/** One cron run: at most `max` emails, recovery first (warmest), then leads, then buyers. */
export async function runNurture(now = Date.now(), max = 40) {
  const budget = { left: max };
  const slots = await getSlots();
  await runRecovery(now, budget, slots);
  await runLeads(now, budget, slots);
  await runBuyers(now, budget, slots);
  return { sent: max - budget.left };
}
