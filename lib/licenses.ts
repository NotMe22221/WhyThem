import "server-only";
import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { sendAdminAlert, sendLicenseKey } from "@/lib/email";
import { getDb, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { signFor, signingReady } from "@/lib/session";
import { LICENSES, isLicenseId, perReportCents, type LicenseId, type LicenseTier } from "@/lib/pipeline/presets";
import { isUniqueViolation } from "@/lib/db-errors";
import { rateLimit } from "@/lib/reports";
import { LICENSE_REFUND_DAYS } from "@/lib/offer-copy";

/*
 * Report-credit licenses. A license is one payment for N reports of one tier (lib/pipeline/presets LICENSES), redeemed
 * with a bearer key on any website, never expiring while WhyThem operates. Only SHA-256(key) and its last 4 characters
 * are stored. The ladder counts a license as its N reports at purchase (lib/slots); running a report with a credit is
 * a $0 test-mode order that never counts as revenue or as a sale.
 */

/** No 0/O, 1/I/L: keys are read aloud, typed from emails and pasted from screenshots. 31 characters. */
export const KEY_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** Characters in a key after "WTL-", in groups of 4. */
export const KEY_CHARS = 16;
const KEY_RE = new RegExp(`^WTL(-[${KEY_ALPHABET}]{4}){${KEY_CHARS / 4}}$`);
const groups = (body: string) => `WTL-${body.match(/.{4}/g)!.join("-")}`;

/**
 * A new key, WTL-XXXX-XXXX-XXXX-XXXX: 16 characters from crypto.randomInt (unbiased), about 79 bits. Long enough that
 * the stored fingerprint (a fast SHA-256) can't be brute-forced from a leaked copy of the licenses table: 31^16 is
 * about 7e23 tries, far beyond any GPU rig even spread over every key ever issued. (Not an HMAC with a server secret:
 * rotating that secret would silently break every key sold.)
 */
export function generateLicenseKey(): string {
  return groups(Array.from({ length: KEY_CHARS }, () => KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)]).join(""));
}

/**
 * The canonical form of whatever was pasted: upper case, spaces and stray punctuation dropped, the dashes put back, and
 * the look-alikes a person might type (O for 0 does not exist in keys, so O→0 is not needed) left for the regex to
 * refuse. Returns null when it can't be a key.
 */
export function normalizeLicenseKey(input: unknown): string | null {
  if (typeof input !== "string" || input.length > 80) return null;
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = raw.startsWith("WTL") ? raw.slice(3) : raw;
  if (body.length !== KEY_CHARS) return null;
  const key = groups(body);
  return KEY_RE.test(key) ? key : null;
}

export const hashLicenseKey = (key: string) => crypto.createHash("sha256").update(`whythem-license:${key}`).digest("hex");
export const keyLast4 = (key: string) => key.slice(-4);
/** "WTL-ABCD": the part a rate limit keys on (it says nothing usable about the rest of the key). */
export const keyPrefix = (key: string) => key.slice(0, 8);
/** "WTL-••••-••••-••••-WXYZ" for emails, pages and admin. */
export const maskedKey = (last4: string) => `WTL-••••-••••-••••-${last4}`;

/* ---------------------------------------------- show-once reveal ---------------------------------------------- */

/**
 * The full key is shown once on the page Stripe returns to (and emailed). Until BOTH have happened it is kept on the
 * order, encrypted with a key derived from the signing secret (a database copy alone can't read it), so a failed email
 * can be resent from /license/admin; the page proves it is the buyer's with a random reveal token whose hash is
 * stored at checkout. The first reveal marks it shown; the sealed copy is deleted once it is shown and emailed.
 */
function revealCipherKey() {
  return crypto.createHash("sha256").update(signFor("price", "license-reveal-key/v1")).digest();
}
export function newRevealToken() {
  const token = crypto.randomBytes(18).toString("base64url");
  return { token, hash: crypto.createHash("sha256").update(token).digest("hex") };
}
export const revealTokenHash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

export function sealKey(key: string): string | null {
  if (!signingReady()) return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", revealCipherKey(), iv);
  const enc = Buffer.concat([c.update(key, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64url")).join(".");
}
export function openKey(sealed: string | null | undefined): string | null {
  if (!sealed || !signingReady()) return null;
  try {
    const [iv, tag, enc] = sealed.split(".").map((x) => Buffer.from(x, "base64url"));
    const d = crypto.createDecipheriv("aes-256-gcm", revealCipherKey(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/* ---------------------------------------------------- issue --------------------------------------------------- */

type Order = typeof schema.orders.$inferSelect;
export type LicenseRow = typeof schema.licenses.$inferSelect;
const rowsOf = <T,>(r: unknown) => (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? [])) as T[];

/** The key's fingerprint is already taken (79 random bits: practically never). The caller picks a new key. */
export class LicenseKeyTaken extends Error {}

/**
 * Create the license a paid (or local-dev) license order bought, with `key`, exactly once: order_id is unique, so a
 * repeated or concurrent webhook finds the existing license instead (`created` false).
 */
export async function issueLicense(order: Pick<Order, "id" | "tier">, email: string, key: string): Promise<{ license: LicenseRow; created: boolean } | null> {
  if (!isLicenseId(order.tier)) return null;
  const db = await getDb();
  const L = schema.licenses;
  const product = LICENSES[order.tier];
  const [existing] = await db.select().from(L).where(eq(L.orderId, order.id));
  if (existing) return { license: existing, created: false };
  try {
    const [row] = await db
      .insert(L)
      .values({ keyHash: hashLicenseKey(key), keyLast4: keyLast4(key), tier: product.tier, total: product.reports, remaining: product.reports, email: email.trim().toLowerCase() || null, orderId: order.id })
      .onConflictDoNothing({ target: L.orderId })
      .returning();
    if (row) return { license: row, created: true };
  } catch (e) {
    if (isUniqueViolation(e)) throw new LicenseKeyTaken();
    throw e;
  }
  const [won] = await db.select().from(L).where(eq(L.orderId, order.id));
  return won ? { license: won, created: false } : null;
}

/* ---------------------------------------------------- redeem -------------------------------------------------- */

/** Messages a buyer sees when a key can't be used. No hint about whether a key exists beyond what its holder can see. */
export const LICENSE_ERRORS = {
  invalid: "That doesn't look like a license key. It looks like WTL-XXXX-XXXX-XXXX-XXXX.",
  unknown: "We couldn't find that license key. Check it against your license email.",
  void: "This license is no longer active (it was refunded). Reply to your license email if that's a mistake.",
  used: "There are no reports left on this license.",
  limited: "Too many tries. Please wait a few minutes and try again.",
  failed: "We couldn't start the report, and your license credit wasn't used. Please try again.",
} as const;

/** Rate limits for anything that takes a key: per caller and per key prefix (WTL-XXXX), 20 tries per 10 minutes. */
export async function licenseRateOk(ip: string, key: string) {
  const [a, b] = await Promise.all([rateLimit(`lic:ip:${ip}`, 20, 10 * 60_000), rateLimit(`lic:key:${keyPrefix(key)}`, 20, 10 * 60_000)]);
  return a && b;
}


export async function licenseByKey(key: string) {
  const db = await getDb();
  const [l] = await db.select().from(schema.licenses).where(eq(schema.licenses.keyHash, hashLicenseKey(key)));
  return l ?? null;
}

type Claim = { id: string; tier: LicenseTier; remaining: number; total: number };

/**
 * Spend one credit on `reportId` and record the redemption in ONE statement, so a credit is never spent without the
 * row that says which report it paid for (no window for a crash or timeout between the two):
 * - the UPDATE is conditional (`remaining > 0`, active, this report not redeemed yet), so any number of parallel
 *   redemptions of the last credit spend it once (the row lock serialises them and the condition is re-checked);
 * - the INSERT records the report (report_id unique: one report never spends two credits).
 * Returns the license after the decrement; "already" when this report has a redemption (another tab or click won;
 * if both passed the check at once, the loser's decrement is given straight back); null when the key is unknown,
 * void or used up.
 */
export async function claimCreditFor(key: string, reportId: string, email: string): Promise<Claim | "already" | null> {
  const db = await getDb();
  const res = await db.execute(sql`
    with c as (
      update licenses set remaining = remaining - 1
      where key_hash = ${hashLicenseKey(key)} and status = 'active' and remaining > 0
        and not exists (select 1 from license_redemptions x where x.report_id = ${reportId}::uuid)
      returning id, tier, remaining, total
    ), i as (
      insert into license_redemptions (license_id, report_id, email)
      select id, ${reportId}::uuid, ${email.trim().toLowerCase()} from c
      on conflict (report_id) do nothing
      returning license_id
    )
    select c.id, c.tier, c.remaining, c.total, exists (select 1 from i) as recorded from c`);
  const [row] = rowsOf<Claim & { recorded: boolean }>(res);
  if (row && !row.recorded) {
    // Lost a same-instant race for this report: the other request's redemption stands, this credit goes back.
    await restoreCredit(row.id);
    return "already";
  }
  if (row) return { id: row.id, tier: row.tier, remaining: Number(row.remaining), total: Number(row.total) };
  const [r] = await db.select({ id: schema.licenseRedemptions.id }).from(schema.licenseRedemptions).where(eq(schema.licenseRedemptions.reportId, reportId));
  return r ? "already" : null;
}

/** How long a redemption may sit with its report not started before a retry may take it over (the first try died). */
export const STALE_REDEMPTION_MS = 2 * 60_000;

/**
 * A redemption whose request died before the report was queued (e.g. a function timeout): the next try for the same
 * report and license takes it over instead of spending a second credit. Exactly one retry wins (a conditional UPDATE
 * that also refreshes its timestamp). false when it isn't stale or belongs to another license.
 */
export async function adoptStaleRedemption(licenseId: string, reportId: string) {
  const db = await getDb();
  const LR = schema.licenseRedemptions;
  const rows = await db
    .update(LR)
    .set({ createdAt: new Date() })
    .where(and(eq(LR.reportId, reportId), eq(LR.licenseId, licenseId), sql`${LR.createdAt} < now() - make_interval(secs => ${STALE_REDEMPTION_MS / 1000})`))
    .returning({ id: LR.id });
  return rows.length > 0;
}

/**
 * Give a credit back after a redemption that couldn't start its report. Never above what the license still has the
 * right to (total minus reports taken back by refunds minus reports run), never below 0, never on a voided license.
 */
export async function restoreCredit(licenseId: string) {
  const db = await getDb();
  await db.execute(sql`
    update licenses set remaining = greatest(0, least(total - removed - (select count(*) from license_redemptions r where r.license_id = licenses.id)::int, remaining + 1))
    where id = ${licenseId} and status = 'active'`);
}

export async function dropRedemption(licenseId: string, reportId: string) {
  const db = await getDb();
  await db.delete(schema.licenseRedemptions).where(and(eq(schema.licenseRedemptions.licenseId, licenseId), eq(schema.licenseRedemptions.reportId, reportId)));
}

/** What the /license page and checkout show for a key: no emails, no report links (the key alone can't open reports). */
export type LicenseView = {
  tier: LicenseTier;
  total: number;
  remaining: number;
  status: "active" | "void";
  last4: string;
  createdAt: string;
  note: string | null;
  redemptions: { domain: string; date: string }[];
};

export async function licenseView(key: string): Promise<LicenseView | null> {
  const l = await licenseByKey(key);
  if (!l) return null;
  const db = await getDb();
  const R = schema.reports;
  const LR = schema.licenseRedemptions;
  const used = await db.select({ domain: R.domain, at: LR.createdAt }).from(LR).innerJoin(R, eq(R.id, LR.reportId)).where(eq(LR.licenseId, l.id)).orderBy(desc(LR.createdAt)).limit(200);
  return {
    tier: l.tier as LicenseTier,
    total: l.total,
    remaining: l.status === "active" ? l.remaining : 0,
    status: l.status === "void" ? "void" : "active",
    last4: l.keyLast4,
    createdAt: new Date(l.createdAt).toISOString(),
    note: l.note,
    redemptions: used.map((u) => ({ domain: u.domain, date: new Date(u.at).toISOString() })),
  };
}

/* ------------------------------------------------ refunds, disputes ---------------------------------------------- */

/**
 * How many reports a refund takes back, in total: proportional to the refunded share of the price, rounded down
 * (a refund of 2 reports' worth on a 5-report license takes 2). A full refund takes them all. Pure.
 */
export function refundRemovalTarget(total: number, amountCents: number, refundedCents: number) {
  if (refundedCents <= 0) return 0;
  if (amountCents <= 0 || refundedCents >= amountCents) return total;
  return Math.min(total, Math.floor((total * refundedCents) / amountCents + 1e-9));
}

/**
 * Bring a license in line with its order after a refund or dispute (idempotent, any order of events):
 * - full refund, or a dispute that took the money: void, no reports left (reports already run stay);
 * - partial refund: take back the refunded share of reports from the unused ones, once (a compare-and-set on
 *   `removed`), and note it on the license.
 */
export async function syncLicenseCredits(order: Pick<Order, "id" | "tier" | "status" | "amountCents" | "refundedCents">, disputeTakesMoney: boolean) {
  if (!isLicenseId(order.tier)) return null;
  const db = await getDb();
  const L = schema.licenses;
  const [l] = await db.select().from(L).where(eq(L.orderId, order.id));
  if (!l) return null;
  const full = order.status === "refunded" || (order.refundedCents > 0 && order.refundedCents >= order.amountCents) || (order.status === "disputed" && disputeTakesMoney);
  if (full) {
    if (l.status === "void" && l.remaining === 0) return "void";
    const why = order.status === "disputed" ? "Payment disputed: the license was voided." : "Refunded in full: the license was voided.";
    await db.update(L).set({ status: "void", remaining: 0, note: why }).where(eq(L.id, l.id));
    return "void";
  }
  const target = refundRemovalTarget(l.total, order.amountCents, order.refundedCents);
  const take = target - l.removed;
  if (take <= 0) return null;
  // Only unused reports can be taken back: `actual` is what was really left (read under the row lock, in the same
  // statement). `removed` still records the refund's full share, so restoreCredit can never hand the rest back.
  const res = await db.execute(sql`
    with prev as (select id, remaining from licenses where id = ${l.id} and removed = ${l.removed} for update)
    update licenses l set removed = ${target}, remaining = greatest(prev.remaining - ${take}, 0),
      note = 'Partly refunded: ' || least(prev.remaining, ${take}) || ' unused report' || case when least(prev.remaining, ${take}) = 1 then '' else 's' end || ' taken back.'
    from prev where l.id = prev.id
    returning least(prev.remaining, ${take})::int as actual`);
  const [row] = rowsOf<{ actual: number }>(res);
  if (!row) return null;
  const actual = Number(row.actual);
  if (actual < take) {
    const over = ((take - actual) * order.amountCents) / l.total / 100;
    await sendAdminAlert(
      `License refund covers ${take} reports but only ${actual} ${actual === 1 ? "was" : "were"} unused`,
      `Order ${order.id} (${order.tier}, license ending ${l.keyLast4}) has been refunded $${(order.refundedCents / 100).toFixed(2)} of $${(order.amountCents / 100).toFixed(2)}. That covers ${take} more report${take === 1 ? "" : "s"}, but only ${actual} ${actual === 1 ? "was" : "were"} unused, so only ${actual} ${actual === 1 ? "was" : "were"} taken back: about $${over.toFixed(2)} was refunded for reports already run.\n\nThe license terms refund unused reports only. Check unused reports before refunding a license.\n\nLicenses: ${appUrl}/license/admin`,
    ).catch((e) => console.error("[license refund alert]", e));
  }
  return "partial";
}

/* ---------------------------------------------------- email --------------------------------------------------- */

/** The license email: the key in full (this and the success page are the only places it's ever shown). Pure. */
export function licenseEmail(x: { key: string; id: LicenseId; priceCents: number }) {
  const l = LICENSES[x.id];
  const per = perReportCents(x.id, x.priceCents);
  const name = l.tier === "pro" ? "Pro Report" : "Snapshot";
  const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
  return {
    subject: `Your WhyThem license key (${l.reports} ${name}s)`,
    text: `Hi,\n\nThanks for buying the ${l.label}. Here is your license key:\n\n    ${x.key}\n\nIt's worth ${l.reports} ${name}s (${money(per)} each) and never expires while WhyThem operates. Use it on any website: yours, a client's, a competitor you're evaluating.\n\nHow to use it:\n1. Go to ${appUrl}/checkout?tier=${l.tier} and enter the website.\n2. On the "Review and pay" step, choose "Have a license key?" and paste the key.\n3. The report runs straight away (no payment) and the link goes to the email you enter there.\n\nCheck how many reports are left, and which websites used it: ${appUrl}/license (paste the key).\n\nKeep the key private: anyone who has it can run reports with it. Share it only with your team or a client you want to give reports to. We store only a fingerprint of it, so this email is your copy. If you lose it, reply and we'll issue a replacement key (the old one then stops working).\n\nUnused reports are refundable within ${LICENSE_REFUND_DAYS} days of purchase (reports already run aren't): just reply.\n\nThanks,\nWhyThem`,
  };
}

/* ------------------------------------------- delivery and support ------------------------------------------- */

type LicenseMeta = { email?: string; licenseSealed?: string; licenseEmailedAt?: string; licenseRevealedAt?: string; discountCents?: number };
const O = () => schema.orders;
const mergeOrderMeta = (patch: Record<string, unknown>) => sql`coalesce(${schema.orders.metadata}, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb`;

/**
 * Delete the sealed key once it's no longer needed: shown on the success page AND emailed. Both the reveal and the
 * email call this after their own write, so whichever lands second deletes it (each statement sees the other's
 * committed write).
 */
export async function dropSealedWhenDelivered(orderId: string) {
  const db = await getDb();
  await db
    .update(O())
    .set({ metadata: sql`${O().metadata} - 'licenseSealed'` })
    .where(and(eq(O().id, orderId), sql`${O().metadata} ? 'licenseRevealedAt'`, sql`${O().metadata} ? 'licenseEmailedAt'`));
}

/**
 * Email the key and record it, or tell the owner it failed (the sealed copy is kept, so /license/admin can resend it).
 * Returns whether the email went out.
 */
export async function emailLicenseKey(order: { id: string; tier: string; amountCents: number; metadata: unknown }, to: string, key: string) {
  if (!isLicenseId(order.tier)) return false;
  const meta = (order.metadata ?? {}) as LicenseMeta;
  const db = await getDb();
  const mail = licenseEmail({ key, id: order.tier, priceCents: order.amountCents + (meta.discountCents ?? 0) });
  const sent = !!to && (await sendLicenseKey(to, mail).catch((e) => (console.error("[license email]", e), false)));
  if (sent) {
    await db.update(O()).set({ metadata: mergeOrderMeta({ licenseEmailedAt: new Date().toISOString() }) }).where(eq(O().id, order.id));
    await dropSealedWhenDelivered(order.id);
    return true;
  }
  await sendAdminAlert(
    `License key email failed: ${order.tier} ending ${keyLast4(key)}`,
    `The license key for order ${order.id} (${LICENSES[order.tier].label}) could not be emailed${to ? ` to ${to}` : " (no email address)"}. The buyer may only have seen it once on screen.\n\nA sealed copy of the key is kept until it has been emailed. Resend it (to a corrected address if needed), or issue a replacement key, from ${appUrl}/license/admin`,
  ).catch((e) => console.error("[license email alert]", e));
  return false;
}

export type SupportResult = { ok: true; last4: string; emailed: boolean; to: string } | { ok: false; error: string };

async function licenseOrder(orderId: string) {
  const db = await getDb();
  const [order] = await db.select().from(O()).where(eq(O().id, orderId));
  if (!order || !isLicenseId(order.tier)) return null;
  const [l] = await db.select().from(schema.licenses).where(eq(schema.licenses.orderId, orderId));
  return { order, license: l ?? null, meta: (order.metadata ?? {}) as LicenseMeta };
}

/** Admin: email the SAME key again, while the sealed copy is still kept (it hasn't been both shown and emailed). */
export async function resendLicenseKey(orderId: string, toOverride?: string): Promise<SupportResult> {
  const x = await licenseOrder(orderId);
  if (!x?.license) return { ok: false, error: "No license for that order." };
  if (x.license.status !== "active") return { ok: false, error: "That license is void (refunded or disputed)." };
  const key = openKey(x.meta.licenseSealed);
  if (!key || keyLast4(key) !== x.license.keyLast4) return { ok: false, error: "No copy of this key is kept any more (it was shown and emailed). Issue a replacement key instead." };
  const to = (toOverride?.trim() || x.license.email || x.meta.email || "").toLowerCase();
  if (toOverride?.trim()) await (await getDb()).update(schema.licenses).set({ email: to }).where(eq(schema.licenses.id, x.license.id));
  const emailed = await emailLicenseKey(x.order, to, key);
  return { ok: true, last4: x.license.keyLast4, emailed, to };
}

/**
 * Admin: replace a lost (or leaked) key. The license keeps its credits, redemptions and order; only the key changes,
 * so the old key stops working at once. The new key is emailed (and kept sealed until it has been, for a resend); it
 * is never shown on the original success page.
 */
export async function reissueLicenseKey(orderId: string, toOverride?: string): Promise<SupportResult> {
  const x = await licenseOrder(orderId);
  if (!x?.license) return { ok: false, error: "No license for that order." };
  if (x.license.status !== "active") return { ok: false, error: "That license is void (refunded or disputed)." };
  const db = await getDb();
  const L = schema.licenses;
  const to = (toOverride?.trim() || x.license.email || x.meta.email || "").toLowerCase();
  for (let i = 0; i < 3; i++) {
    const key = generateLicenseKey();
    const sealed = sealKey(key);
    try {
      const day = new Date().toISOString().slice(0, 10);
      await db
        .update(L)
        .set({ keyHash: hashLicenseKey(key), keyLast4: keyLast4(key), email: to || null, note: sql`coalesce(${L.note} || ' ', '') || ${`Key replaced on ${day}.`}` })
        .where(eq(L.id, x.license.id));
    } catch (e) {
      if (isUniqueViolation(e)) continue;
      throw e;
    }
    await db
      .update(O())
      .set({ metadata: sql`(coalesce(${O().metadata}, '{}'::jsonb) - 'licenseEmailedAt') || ${JSON.stringify({ ...(sealed ? { licenseSealed: sealed } : {}), licenseRevealedAt: x.meta.licenseRevealedAt ?? new Date().toISOString() })}::jsonb` })
      .where(eq(O().id, orderId));
    const [order] = await db.select().from(O()).where(eq(O().id, orderId));
    const emailed = await emailLicenseKey(order ?? x.order, to, key);
    return { ok: true, last4: keyLast4(key), emailed, to };
  }
  return { ok: false, error: "Couldn't create a unique key. Try again." };
}

/** One row of /license/admin: a license order, its license and how its credits add up. */
export type LicenseAdminRow = {
  orderId: string;
  tier: string;
  orderStatus: string;
  amountCents: number;
  refundedCents: number;
  livemode: boolean;
  paidAt: string | null;
  email: string | null;
  license: { id: string; last4: string; status: string; total: number; remaining: number; removed: number; note: string | null } | null;
  /** Reports run with it (redemption rows). */
  used: number;
  /** Redemptions whose report never started (the request died): a retry takes them over; otherwise give them back. */
  stuck: number;
  /** remaining minus what it should be (total - removed - used, at least 0) on an active license. 0 = consistent. */
  drift: number;
  emailed: boolean;
  revealed: boolean;
  /** A sealed copy is still kept: "Resend key" works. */
  resendable: boolean;
};

/** The credits arithmetic for one license. Pure. */
export function creditDrift(l: { status: string; total: number; remaining: number; removed: number }, used: number) {
  if (l.status !== "active") return 0;
  return l.remaining - Math.max(0, l.total - l.removed - used);
}

/** Every license order (paid or not yet issued), newest first, for /license/admin. */
export async function licenseAdminRows(limit = 200): Promise<LicenseAdminRow[]> {
  const db = await getDb();
  const res = await db.execute(sql`
    select o.id as order_id, o.tier, o.status as order_status, o.amount_cents, o.refunded_cents, o.livemode, o.paid_at, o.metadata,
      l.id as license_id, l.key_last4, l.status as license_status, l.total, l.remaining, l.removed, l.note, l.email as license_email,
      (select count(*) from license_redemptions r where r.license_id = l.id)::int as used,
      (select count(*) from license_redemptions r join reports p on p.id = r.report_id
        where r.license_id = l.id and p.status in ('draft', 'awaiting_payment') and p.order_id is null and r.created_at < now() - interval '10 minutes')::int as stuck
    from orders o left join licenses l on l.order_id = o.id
    where left(o.tier, 4) = 'lic_' and o.status not in ('pending', 'superseded', 'expired')
    order by o.created_at desc limit ${limit}`);
  type Raw = {
    order_id: string; tier: string; order_status: string; amount_cents: number; refunded_cents: number; livemode: boolean; paid_at: string | Date | null; metadata: unknown;
    license_id: string | null; key_last4: string | null; license_status: string | null; total: number | null; remaining: number | null; removed: number | null; note: string | null; license_email: string | null;
    used: number; stuck: number;
  };
  return rowsOf<Raw>(res).map((r) => {
    const meta = (r.metadata ?? {}) as LicenseMeta;
    const license = r.license_id
      ? { id: r.license_id, last4: r.key_last4 ?? "", status: r.license_status ?? "active", total: Number(r.total), remaining: Number(r.remaining), removed: Number(r.removed), note: r.note }
      : null;
    const used = Number(r.used ?? 0);
    return {
      orderId: r.order_id,
      tier: r.tier,
      orderStatus: r.order_status,
      amountCents: Number(r.amount_cents),
      refundedCents: Number(r.refunded_cents ?? 0),
      livemode: !!r.livemode,
      paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
      email: r.license_email ?? meta.email ?? null,
      license,
      used,
      stuck: Number(r.stuck ?? 0),
      drift: license ? creditDrift(license, used) : 0,
      emailed: !!meta.licenseEmailedAt,
      revealed: !!meta.licenseRevealedAt,
      resendable: !!meta.licenseSealed,
    };
  });
}

/**
 * Admin: give back the credits of redemptions whose report never started (the request died and nobody retried),
 * older than 10 minutes. Each is dropped and its credit restored (restoreCredit caps it). Returns how many.
 */
export async function releaseStuckRedemptions(licenseId: string) {
  const db = await getDb();
  const res = await db.execute(sql`
    delete from license_redemptions r using reports p
    where r.license_id = ${licenseId} and p.id = r.report_id and p.status in ('draft', 'awaiting_payment') and p.order_id is null
      and r.created_at < now() - interval '10 minutes'
    returning r.id`);
  const n = rowsOf(res).length;
  for (let i = 0; i < n; i++) await restoreCredit(licenseId);
  return n;
}
