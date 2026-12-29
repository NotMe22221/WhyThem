import "server-only";
import crypto from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, like, notInArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, env, has, isProd } from "@/lib/env";
import { sendMarketingStatus } from "@/lib/email";
import { canonicalEmail } from "@/lib/friend-referral";
import { emailKey } from "@/lib/nurture";
import { NOT_VISITOR_SOURCES } from "@/lib/activity";
import { LADDER, dollars, slotLine, type Slots } from "@/lib/ladder";
import { liveSlots } from "@/lib/slots";
import { LAUNCH_DEAL, launchDealView, promo } from "@/lib/promos";
import { stripe } from "@/lib/stripe";
import { POSTAL_ADDRESS, PRODUCT_HUNT_URL } from "@/lib/site";
import { signingReady } from "@/lib/session";
import { GUARANTEE } from "@/lib/guarantee";
import { PRODUCT_NEWS_CONSENT_SINCE } from "@/lib/consent";

/*
 * Launch broadcast: one email to everyone who opted in to follow-ups, sent by hand from /admin/broadcast. Never runs
 * automatically. Every send goes through sendMarketing (unsubscribe link + postal address, skips unsubscribed people).
 *
 * Exactly once per person per campaign: before each send we claim a row keyed bc:<campaign>:<person> in rate_limits
 * (its primary key makes the claim atomic, so a double click, a retry or two tabs can never email someone twice), and
 * record nurture_sent with step broadcast:<campaign>, so the automatic follow-ups keep their one-email-a-day gap. The
 * events count as claims too, so even if bc:* rows were ever purged nobody who got the email gets it again. Each send
 * carries the claim key as Resend's idempotency key, so a retry after an ambiguous failure is dropped by Resend; a
 * claim is released only when Resend definitely refused the email.
 *
 * Consent scope: people were told what they'd get when they ticked the box (free check: "two short follow-up emails
 * with tips on my results and the current price"; checkout: "a link to my saved checkout plus one reminder"; the
 * privacy page says the same). A launch announcement goes beyond that. So sending is refused until both are set:
 * BROADCAST_CONSENT_FORMS, the opt-in forms whose wording now covers product news ("free_check" = the free check form
 * and the result-page email box; "checkout" = the checkout box, which also covers paid reports), and
 * BROADCAST_CONSENT_SINCE, the moment that wording went live. A person is covered only by an opt-in row from a listed
 * form, made on or after that moment; an opt-in on any other form never counts, however recent. See SEND_KIT.md §b.
 */

export const DEFAULT_CAMPAIGN = "ph-launch-2026-12";
export const CAMPAIGN_RE = /^[a-z0-9][a-z0-9-]{2,39}$/;
export const BROADCAST = {
  /** Most emails per click (Resend's default limit is 2 requests a second; we send one about every 0.55s). */
  BATCH_MAX: 150,
  GAP_MS: 550,
  /** Stop well inside Vercel's 300s function limit; the next click continues. */
  TIME_BUDGET_MS: 240_000,
  /** A batch holds the campaign lock this long at most (a crashed batch frees it after this). */
  LOCK_MS: 300_000,
  /** One email a day per person (lib/nurture PERSON_GAP_DAYS). */
  PERSON_GAP_MS: 24 * 3600e3,
} as const;
export const stepKey = (campaignId: string) => `broadcast:${campaignId}`;
/** Product Hunt launch day (Pacific time). */
export const LAUNCH_DAY_PT = "2026-12-29";

/** The moment opt-in wording started covering product news (BROADCAST_CONSENT_SINCE, ISO), or null. */
export function consentSince(raw: string | undefined = process.env.BROADCAST_CONSENT_SINCE ?? PRODUCT_NEWS_CONSENT_SINCE): Date | null {
  const v = raw?.trim();
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t) : null;
}

/** Opt-in forms, and the candidate sources each one's wording governs. */
export const CONSENT_FORMS = { free_check: ["free_check"], checkout: ["report", "checkout"] } as const;
export type ConsentForm = keyof typeof CONSENT_FORMS;

/** The forms whose wording covers product news (BROADCAST_CONSENT_FORMS, comma-separated), or [] when unset. Unknown names are ignored. */
export function consentForms(raw: string | undefined = process.env.BROADCAST_CONSENT_FORMS ?? "free_check,checkout"): ConsentForm[] {
  const names = (raw ?? "").split(",").map((x) => x.trim().toLowerCase());
  return (Object.keys(CONSENT_FORMS) as ConsentForm[]).filter((f) => names.includes(f));
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEST_DOMAINS = /(^|\.)(example\.(com|org|net)|test|example|invalid|localhost|mailinator\.com)$/;

/** Ours, test and diagnostic addresses: never in a broadcast. Pure. */
export function isInternalEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  const local = e.slice(0, at);
  const domain = e.slice(at + 1);
  return (
    domain === "whythem.dev" ||
    domain.endsWith(".whythem.dev") ||
    TEST_DOMAINS.test(domain) ||
    /^diagnostic([+.-]|$)/.test(local) ||
    /^(test|testing)(\d*|[+._-].*)$/.test(local)
  );
}

export type Candidate = { email: string; consentAt: Date; source: "free_check" | "report" | "checkout" };
export type Person = {
  canonical: string;
  email: string;
  eks: string[];
  /** Latest opt-in on any form (for display). Coverage is decided per opt-in: see covered(). */
  consentAt: Date;
  sources: string[];
  consents: { source: Candidate["source"]; at: Date }[];
};
export type Audience = {
  /** Everyone who opted in, deduped, minus ours/test addresses and unsubscribes (newest address first per person). */
  people: Person[];
  excluded: { internal: number; unsubscribed: number; invalid: number };
};

/** Dedupe by canonical email (ann+x@gmail.com = a.nn@googlemail.com), drop ours/test and unsubscribed. Pure. */
export function buildAudience(cands: readonly Candidate[], optedOutCanonical: ReadonlySet<string>): Audience {
  const excluded = { internal: 0, unsubscribed: 0, invalid: 0 };
  const byKey = new Map<string, { addrs: Map<string, number>; consentAt: Date; sources: Set<string>; consents: Person["consents"] }>();
  for (const c of cands) {
    const email = c.email.trim();
    if (!EMAIL_RE.test(email)) {
      excluded.invalid++;
      continue;
    }
    const key = canonicalEmail(email);
    const p = byKey.get(key) ?? { addrs: new Map<string, number>(), consentAt: c.consentAt, sources: new Set<string>(), consents: [] };
    p.addrs.set(email.toLowerCase(), Math.max(p.addrs.get(email.toLowerCase()) ?? 0, c.consentAt.getTime()));
    if (c.consentAt > p.consentAt) p.consentAt = c.consentAt;
    p.sources.add(c.source);
    p.consents.push({ source: c.source, at: c.consentAt });
    byKey.set(key, p);
  }
  const people: Person[] = [];
  for (const [canonical, p] of [...byKey].sort(([a], [b]) => a.localeCompare(b))) {
    const addrs = [...p.addrs].sort((a, b) => b[1] - a[1]).map(([e]) => e);
    if (isInternalEmail(canonical) || addrs.some(isInternalEmail)) {
      excluded.internal++;
      continue;
    }
    if (optedOutCanonical.has(canonical)) {
      excluded.unsubscribed++;
      continue;
    }
    people.push({ canonical, email: addrs[0], eks: addrs.map(emailKey), consentAt: p.consentAt, sources: [...p.sources].sort(), consents: p.consents });
  }
  return { people, excluded };
}

/**
 * The people whose opt-in covers a broadcast: at least one opt-in on a form in `forms`, made on or after `since`. An
 * opt-in on another form (whose wording may still promise only follow-ups) never counts, even if it's later. Nobody
 * while `since` is unset or no form is listed. Pure.
 */
export function covered(people: readonly Person[], since: Date | null, forms: readonly ConsentForm[]): Person[] {
  if (!since || !forms.length) return [];
  const ok = new Set<string>(forms.flatMap((f) => CONSENT_FORMS[f]));
  return people.filter((p) => p.consents.some((c) => ok.has(c.source) && c.at >= since));
}

/** Everyone who ticked an opt-in box: free checks and reports (any kind) and paid orders. */
export async function loadCandidates(): Promise<Candidate[]> {
  const db = await getDb();
  const R = schema.reports;
  const O = schema.orders;
  const reports = await db
    .select({ email: R.email, consentAt: R.consentAt, createdAt: R.createdAt, kind: R.kind })
    .from(R)
    .where(
      and(
        eq(R.marketingConsent, true),
        sql`${R.email} is not null`,
        isNull(R.agencyId),
        isNull(R.whiteLabel),
        or(isNull(R.source), notInArray(R.source, NOT_VISITOR_SOURCES)),
      ),
    );
  const orders = await db
    .select({ email: sql<string | null>`${O.metadata}->>'email'`, createdAt: O.createdAt })
    .from(O)
    .where(
      and(
        sql`(${O.metadata}->>'consent') = 'true'`,
        sql`${O.metadata}->>'email' is not null`,
        inArray(O.status, isProd ? ["paid", "partially_refunded"] : ["paid", "partially_refunded", "dev_unpaid"]),
        isProd ? eq(O.livemode, true) : undefined,
      ),
    );
  return [
    ...reports.map((r) => ({ email: r.email!, consentAt: r.consentAt ?? r.createdAt, source: (r.kind === "teaser" ? "free_check" : "report") as Candidate["source"] })),
    ...orders.map((o) => ({ email: o.email!, consentAt: o.createdAt, source: "checkout" as const })),
  ];
}

export async function optedOutCanonical(): Promise<Set<string>> {
  const db = await getDb();
  const rows = await db.select({ email: schema.emailOptouts.email }).from(schema.emailOptouts);
  return new Set(rows.map((r) => canonicalEmail(r.email)));
}

export async function getAudience() {
  const a = buildAudience(await loadCandidates(), await optedOutCanonical());
  const since = consentSince();
  const forms = consentForms();
  return { ...a, since, forms, covered: covered(a.people, since, forms) };
}

/* ------------------------------------------------------------------------------------------------------------------
 * The email
 * ---------------------------------------------------------------------------------------------------------------- */
export type Draft = { subject: string; body: string };
export type Vars = { ph: string; deal: string; prices: string; licenses: string; check: string; sign: string };

export const PLACEHOLDERS = ["{{ph}}", "{{deal}}", "{{prices}}", "{{licenses}}", "{{check}}", "{{sign}}"] as const;

/** The prefilled launch email. Placeholders are filled when each batch is sent, so prices and the deal are never stale. */
export const DEFAULT_DRAFT: Draft = {
  subject: "WhyThem is live: see which companies AI recommends instead of you",
  body: [
    "Hi,",
    "",
    "WhyThem shows you which companies ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews recommend when your buyers ask, which pages those answers lean on, and what to fix first. (It's independent and not affiliated with any of them.)",
    "",
    "{{ph}}",
    "",
    "{{deal}}",
    "",
    "{{prices}}",
    "",
    "{{licenses}}",
    "",
    "Not sure yet? The free check takes about a minute and needs no card: {{check}}",
    "",
    "Thanks for trying WhyThem early. Questions or feedback? Just reply, I read every one.",
    "",
    "{{sign}}",
  ].join("\n"),
};

const ptDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

/** The lines the placeholders stand for. Pure (the caller passes live prices and the deal). */
export function buildVars(x: {
  now: number;
  slots: Slots;
  deal: { percentOff: number; code: string; expiresAt: string; maxUses: number } | null;
  phUrl: string | null;
  appUrl: string;
  campaignId: string;
  sign: string;
}): Vars {
  const ph = x.phUrl
    ? `We launched on Product Hunt ${ptDay(x.now) === LAUNCH_DAY_PT ? "today" : "on Tuesday, December 29"}. If you try it, we'd really value an honest comment there: ${x.phUrl}`
    : "";
  const deal = x.deal
    ? `Launch deal: code ${x.deal.code} takes ${x.deal.percentOff}% off any order until ${dealEnd(x.deal.expiresAt)} (enter it on the payment page). The code has ${x.deal.maxUses} uses in total.`
    : "";
  const { snapshot, pro } = x.slots;
  const paren = (l: string | null) => (l ? ` (${l})` : "");
  // Same rule as the pricing page: the Snapshot has its own ladder but is held at least one step below the Pro Report.
  const prices = `Prices start low and only go up as real orders come in: the Pro Report and done-for-you rise $${LADDER.STEP_CENTS / 100} after every ${LADDER.PER_SLOT} paid sales (never above ${dollars(LADDER.MAX_CENTS)}); the Snapshot rises with its own sales and always stays at least $${LADDER.STEP_CENTS / 100} below the Pro Report. Right now the Snapshot is ${dollars(snapshot.priceCents)}${paren(slotLine(snapshot))} and the Pro Report is ${dollars(pro.priceCents)}${paren(slotLine(pro))}. One-time payments, no subscription, ${GUARANTEE.short} on reports.`;
  const licenses = `Need reports for several sites or clients? Report-credit licenses are one payment for a bundle of report credits, no subscription: ${x.appUrl}/pricing#licenses`;
  const check = `${x.appUrl}/?utm_source=email&utm_medium=broadcast&utm_campaign=${encodeURIComponent(x.campaignId)}`;
  return { ph, deal, prices, licenses, check, sign: x.sign };
}

/** "Friday, January 1, 12:00am PT (so through Thursday, December 31)" for a deadline at Pacific midnight. Pure. */
export function dealEnd(expiresAt: string): string {
  const t = Date.parse(expiresAt);
  const fmt = (ms: number, o: Intl.DateTimeFormatOptions) => new Date(ms).toLocaleString("en-US", { timeZone: "America/Los_Angeles", ...o });
  const day = fmt(t, { weekday: "long", month: "long", day: "numeric" });
  const time = fmt(t, { hour: "numeric", minute: "2-digit", hour12: true }).replace(/\s*AM$/, "am").replace(/\s*PM$/, "pm");
  const midnight = time === "12:00am";
  return `${day}, ${time} PT${midnight ? ` (so through ${fmt(t - 1, { weekday: "long", month: "long", day: "numeric" })})` : ""}`;
}

/** Fill placeholders; a placeholder with nothing to say (no PH link, deal over) disappears with its blank line. Pure. */
export function renderBroadcast(d: Draft, v: Vars): Draft {
  const fill = (s: string) =>
    s
      .replace(/\{\{(ph|deal|prices|licenses|check|sign)\}\}/g, (_, k: keyof Vars) => v[k])
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  return { subject: fill(d.subject).replace(/\s+/g, " "), body: fill(d.body) };
}

/** Live values: current prices (uncached), the launch deal only while Stripe accepts it, PH link if set. */
export async function liveVars(campaignId: string, now = Date.now()): Promise<Vars> {
  const p = promo(LAUNCH_DEAL);
  let view = null;
  try {
    const s = stripe();
    const state = s ? ((await s.promotionCodes.list({ code: p.code, limit: 1 }, { timeout: 5000, maxNetworkRetries: 1 })).data[0] ?? null) : "no-stripe";
    view = launchDealView(p, state, now);
  } catch (e) {
    console.error("[broadcast] could not read the launch deal from Stripe; leaving it out", e);
  }
  return buildVars({
    now,
    slots: await liveSlots(),
    deal: view ? { code: view.code, percentOff: view.percentOff, expiresAt: view.expiresAt, maxUses: p.maxRedemptions } : null,
    phUrl: PRODUCT_HUNT_URL,
    appUrl,
    campaignId,
    sign: env.FOUNDER_NAME,
  });
}

/* ------------------------------------------------------------------------------------------------------------------
 * Drafts and the locked campaign text
 * ---------------------------------------------------------------------------------------------------------------- */
const clampDraft = (d: Draft): Draft => ({ subject: d.subject.trim().slice(0, 200), body: d.body.replace(/\r\n/g, "\n").trim().slice(0, 10_000) });

async function latestEvent(name: string, campaignId: string) {
  const db = await getDb();
  const [row] = await db
    .select({ props: schema.events.props })
    .from(schema.events)
    .where(and(eq(schema.events.name, name), sql`${schema.events.props}->>'campaignId' = ${campaignId}`))
    .orderBy(desc(schema.events.createdAt))
    .limit(1);
  return (row?.props ?? null) as (Draft & { campaignId: string }) | null;
}

/** The campaign's text: locked once sending started (every batch sends the same words), else the saved draft. */
export async function loadDraft(campaignId: string): Promise<{ draft: Draft; locked: boolean }> {
  const locked = await latestEvent("broadcast_campaign", campaignId);
  if (locked) return { draft: { subject: locked.subject, body: locked.body }, locked: true };
  const draft = await latestEvent("broadcast_draft", campaignId);
  return { draft: draft ? { subject: draft.subject, body: draft.body } : DEFAULT_DRAFT, locked: false };
}

export async function saveDraft(campaignId: string, d: Draft) {
  if (!CAMPAIGN_RE.test(campaignId)) return;
  const db = await getDb();
  await db.insert(schema.events).values({ name: "broadcast_draft", props: { campaignId, ...clampDraft(d) } });
}

/* ------------------------------------------------------------------------------------------------------------------
 * Sending
 * ---------------------------------------------------------------------------------------------------------------- */
const RL = schema.rateLimits;
const personHash = (canonical: string) => crypto.createHash("sha256").update(canonical).digest("hex").slice(0, 24);
const claimKey = (campaignId: string, canonical: string) => `bc:${campaignId}:${personHash(canonical)}`;
const lockKey = (campaignId: string) => `bclock:${campaignId}`;

/**
 * Readiness problems that would make every email skipped or undelivered. Without RESEND_API_KEY emails are only
 * logged, so a batch would claim everyone and report them sent while nobody gets anything: refused, except outside
 * production with BROADCAST_LOG_ONLY=1 (local testing).
 */
export function notReady(x: { resend?: boolean; prod?: boolean; logOnly?: boolean } = {}): string[] {
  const resend = x.resend ?? has.resend;
  const prod = x.prod ?? isProd;
  const logOnly = x.logOnly ?? process.env.BROADCAST_LOG_ONLY === "1";
  const out: string[] = [];
  if (!POSTAL_ADDRESS) out.push("POSTAL_ADDRESS is not set (every marketing email needs it in the footer).");
  if (!signingReady()) out.push("SESSION_SECRET is not set (needed to sign unsubscribe links).");
  if (!resend && (prod || !logOnly))
    out.push(
      prod
        ? "RESEND_API_KEY is not set: nothing would be delivered (emails would only be logged, and everyone would be marked as sent)."
        : "RESEND_API_KEY is not set: emails would only be logged. For a local test, set BROADCAST_LOG_ONLY=1.",
    );
  return out;
}

/**
 * Who already has (or may have) this campaign: claim rows (rate_limits bc:<campaign>:*) and, independently, the
 * events written after each attempt (nurture_sent with step broadcast:<campaign>, broadcast_unsure, broadcast_skip).
 * The events make it safe even if claim rows were ever deleted. Never purge bc:* / bclock:* rows anyway.
 */
async function claimedSet(campaignId: string): Promise<{ keys: Set<string>; eks: Set<string> }> {
  const db = await getDb();
  const rows = await db.select({ key: RL.key }).from(RL).where(like(RL.key, `bc:${campaignId}:%`));
  const ev = await db
    .select({ ek: sql<string | null>`${schema.events.props}->>'ek'` })
    .from(schema.events)
    .where(
      or(
        and(eq(schema.events.name, "nurture_sent"), sql`${schema.events.props}->>'step' = ${stepKey(campaignId)}`),
        and(inArray(schema.events.name, ["broadcast_unsure", "broadcast_skip"]), sql`${schema.events.props}->>'campaignId' = ${campaignId}`),
      ),
    );
  return { keys: new Set(rows.map((r) => r.key)), eks: new Set(ev.map((e) => e.ek).filter((x): x is string => !!x)) };
}

const isClaimed = (c: { keys: Set<string>; eks: Set<string> }, campaignId: string, p: Person) => c.keys.has(claimKey(campaignId, p.canonical)) || p.eks.some((ek) => c.eks.has(ek));

/** ek -> latest nurture email time, for the one-email-a-day gap. */
async function recentSends(now: number): Promise<Map<string, number>> {
  const db = await getDb();
  const rows = await db
    .select({ ek: sql<string>`${schema.events.props}->>'ek'`, at: sql<string | null>`${schema.events.props}->>'at'`, createdAt: schema.events.createdAt })
    .from(schema.events)
    .where(and(eq(schema.events.name, "nurture_sent"), gte(schema.events.createdAt, new Date(now - 3 * BROADCAST.PERSON_GAP_MS))));
  const m = new Map<string, number>();
  for (const r of rows) {
    const t = r.at ? Number(r.at) : r.createdAt.getTime();
    if (r.ek) m.set(r.ek, Math.max(m.get(r.ek) ?? 0, t));
  }
  return m;
}

const waitingForGap = (p: Person, recent: Map<string, number>, now: number) => p.eks.some((ek) => now - (recent.get(ek) ?? -Infinity) < BROADCAST.PERSON_GAP_MS);

export type Progress = { total: number; sent: number; waiting: number; remaining: number };

/** Where a campaign stands. `sent` counts people already claimed (sent or being sent). */
export async function campaignProgress(campaignId: string, people: readonly Person[], now = Date.now()): Promise<Progress> {
  const claimed = await claimedSet(campaignId);
  const recent = await recentSends(now);
  let sent = 0;
  let waiting = 0;
  for (const p of people) {
    if (isClaimed(claimed, campaignId, p)) sent++;
    else if (waitingForGap(p, recent, now)) waiting++;
  }
  return { total: people.length, sent, waiting, remaining: people.length - sent };
}

export type SendResult =
  | {
      ok: true;
      sent: number;
      /** Definitely refused by the provider: released, retried on the next click. */
      failed: number;
      /** The provider's answer was lost (network error, 5xx): may have been delivered, so never retried. */
      unsure: number;
      unsubscribed: number;
      waiting: number;
      remaining: number;
      total: number;
      stoppedBy: "done" | "batch" | "time";
    }
  | { ok: false; reason: "confirm" | "campaign" | "not_ready" | "consent_scope" | "busy" | "empty"; message: string };

export type SendDeps = {
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  vars?: Vars;
  /** Override the audience (tests). */
  people?: Person[];
  since?: Date | null;
  forms?: ConsentForm[];
};

/**
 * Send the next batch of a campaign. Refuses unless `confirm` is exactly "SEND". Safe to call again and again (and
 * concurrently): each person is claimed atomically before their email goes out, so nobody gets it twice.
 */
export async function sendBroadcastBatch(input: { campaignId: string; confirm: string; draft: Draft }, deps: SendDeps = {}): Promise<SendResult> {
  const clock = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const started = clock();
  const { campaignId } = input;
  if (input.confirm.trim() !== "SEND") return { ok: false, reason: "confirm", message: "Type SEND (in capitals) to confirm. Nothing was sent." };
  if (!CAMPAIGN_RE.test(campaignId)) return { ok: false, reason: "campaign", message: "Campaign key: 3–40 lowercase letters, digits or dashes." };
  const problems = notReady();
  if (problems.length) return { ok: false, reason: "not_ready", message: problems.join(" ") };
  const since = deps.since !== undefined ? deps.since : consentSince();
  const forms = deps.forms ?? consentForms();
  if (!since || !forms.length)
    return {
      ok: false,
      reason: "consent_scope",
      message: `Not sent: ${!since ? "BROADCAST_CONSENT_SINCE" : "BROADCAST_CONSENT_FORMS"} is not set. The opt-in boxes and privacy page promise only follow-ups about each person's own check or checkout, not product news. Update that wording on every form, set BROADCAST_CONSENT_FORMS to the forms you changed and BROADCAST_CONSENT_SINCE to when the change went live, redeploy (marketing/SEND_KIT.md §b).`,
    };
  const audience = covered(deps.people ?? (await getAudience()).people, since, forms);
  if (!audience.length) return { ok: false, reason: "empty", message: "Nobody in the audience yet (no one has opted in on an updated form since BROADCAST_CONSENT_SINCE)." };

  const db = await getDb();
  // One batch at a time per campaign (a second click while one runs is told to wait; claims stop double sends anyway).
  const lock = await db
    .insert(RL)
    .values({ key: lockKey(campaignId), count: 1, windowStart: new Date(started) })
    .onConflictDoUpdate({ target: RL.key, set: { windowStart: new Date(started), count: sql`${RL.count} + 1` }, setWhere: sql`${RL.windowStart} < ${new Date(started - BROADCAST.LOCK_MS)}` })
    .returning({ key: RL.key });
  if (!lock.length) return { ok: false, reason: "busy", message: "Another batch of this campaign is still sending. Wait a few minutes, then reload." };
  try {
    // Lock the text at the first batch, so every batch sends the same words.
    let draft = clampDraft(input.draft);
    const locked = await latestEvent("broadcast_campaign", campaignId);
    if (locked) draft = { subject: locked.subject, body: locked.body };
    else await db.insert(schema.events).values({ name: "broadcast_campaign", props: { campaignId, ...draft, lockedAt: new Date(started).toISOString() } });
    const mail = renderBroadcast(draft, deps.vars ?? (await liveVars(campaignId, started)));

    const claimed = await claimedSet(campaignId);
    const recent = await recentSends(started);
    let sent = 0;
    let failed = 0;
    let unsure = 0;
    let unsubscribed = 0;
    let waiting = 0;
    let stoppedBy: "done" | "batch" | "time" = "done";
    const done = new Set<string>();
    for (const p of audience) {
      const key = claimKey(campaignId, p.canonical);
      if (isClaimed(claimed, campaignId, p)) {
        done.add(p.canonical);
        continue;
      }
      if (waitingForGap(p, recent, clock())) {
        waiting++;
        continue;
      }
      if (sent + failed + unsure >= BROADCAST.BATCH_MAX) {
        stoppedBy = "batch";
        break;
      }
      if (clock() - started > BROADCAST.TIME_BUDGET_MS) {
        stoppedBy = "time";
        break;
      }
      const got = await db.insert(RL).values({ key, count: 1, windowStart: new Date(clock()) }).onConflictDoNothing().returning({ key: RL.key });
      if (!got.length) {
        done.add(p.canonical); // claimed by a parallel batch
        continue;
      }
      done.add(p.canonical);
      // The claim key doubles as Resend's idempotency key: a repeat within 24 hours is dropped by Resend.
      const status = await sendMarketingStatus(p.email, mail.subject, mail.body, { idempotencyKey: key });
      if (status === "sent" || status === "logged") {
        sent++;
        await db.insert(schema.events).values({ name: "nurture_sent", props: { ek: p.eks[0], step: stepKey(campaignId), at: clock() } });
      } else if (status === "unsubscribed") {
        unsubscribed++; // unsubscribed meanwhile: keep the claim, never retry
        await db.insert(schema.events).values({ name: "broadcast_skip", props: { campaignId, ek: p.eks[0], why: "unsubscribed" } });
      } else if (status === "unknown") {
        unsure++; // may have been delivered: keep the claim, never retry (a second email is worse than a missing one)
        await db.insert(schema.events).values({ name: "broadcast_unsure", props: { campaignId, ek: p.eks[0], at: clock() } });
      } else {
        failed++; // definitely refused (or skipped for config): release so the next click tries again
        await db.delete(RL).where(eq(RL.key, key));
        done.delete(p.canonical);
      }
      await sleep(BROADCAST.GAP_MS);
    }
    const remaining = audience.filter((p) => !done.has(p.canonical)).length;
    await db.insert(schema.events).values({ name: "broadcast_batch", props: { campaignId, sent, failed, unsure, unsubscribed, waiting, remaining } });
    return { ok: true, sent, failed, unsure, unsubscribed, waiting, remaining, total: audience.length, stoppedBy };
  } finally {
    await db.delete(RL).where(eq(RL.key, lockKey(campaignId)));
  }
}

/** Send the rendered email to ADMIN_EMAIL only (same footer as everyone gets). Claims nothing. */
export async function sendBroadcastTest(input: { campaignId: string; draft: Draft }, deps: { vars?: Vars } = {}): Promise<{ ok: boolean; message: string }> {
  if (!env.ADMIN_EMAIL) return { ok: false, message: "ADMIN_EMAIL is not set: nowhere to send the test." };
  const problems = notReady();
  if (problems.length) return { ok: false, message: problems.join(" ") };
  const mail = renderBroadcast(clampDraft(input.draft), deps.vars ?? (await liveVars(input.campaignId)));
  const status = await sendMarketingStatus(env.ADMIN_EMAIL, `[Test] ${mail.subject}`, mail.body);
  const ok = status === "sent" || status === "logged";
  return { ok, message: ok ? `Test sent to ${env.ADMIN_EMAIL}.` : `The test to ${env.ADMIN_EMAIL} was not sent (unsubscribed, or the email provider refused it: see Recent emails on /admin).` };
}
