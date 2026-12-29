import "server-only";
import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { signFor, signingReady } from "@/lib/session";
import { LICENSES, isLicenseId, perReportCents, type LicenseId, type LicenseTier } from "@/lib/pipeline/presets";
import { isUniqueViolation } from "@/lib/db-errors";
import { rateLimit } from "@/lib/reports";

/*
 * Report-credit licenses. A license is one payment for N reports of one tier (lib/pipeline/presets LICENSES), redeemed
 * with a bearer key on any website, never expiring while WhyThem operates. Only SHA-256(key) and its last 4 characters
 * are stored. The ladder counts a license as its N reports at purchase (lib/slots); running a report with a credit is
 * a $0 test-mode order that never counts as revenue or as a sale.
 */

/** No 0/O, 1/I/L: keys are read aloud, typed from emails and pasted from screenshots. 31 characters. */
export const KEY_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const KEY_RE = new RegExp(`^WTL-[${KEY_ALPHABET}]{4}-[${KEY_ALPHABET}]{4}-[${KEY_ALPHABET}]{4}$`);

/** A new key, WTL-XXXX-XXXX-XXXX: 12 characters from crypto.randomInt (unbiased), about 59 bits. */
export function generateLicenseKey(): string {
  const chars = Array.from({ length: 12 }, () => KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)]);
  return `WTL-${chars.slice(0, 4).join("")}-${chars.slice(4, 8).join("")}-${chars.slice(8).join("")}`;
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
  if (body.length !== 12) return null;
  const key = `WTL-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8)}`;
  return KEY_RE.test(key) ? key : null;
}

export const hashLicenseKey = (key: string) => crypto.createHash("sha256").update(`whythem-license:${key}`).digest("hex");
export const keyLast4 = (key: string) => key.slice(-4);
/** "WTL-ABCD": the part a rate limit keys on (it says nothing usable about the rest of the key). */
export const keyPrefix = (key: string) => key.slice(0, 8);
/** "WTL-••••-••••-WXYZ" for emails, pages and admin. */
export const maskedKey = (last4: string) => `WTL-••••-••••-${last4}`;

/* ---------------------------------------------- show-once reveal ---------------------------------------------- */

/**
 * The full key is shown once on the page Stripe returns to (and emailed). Until then it is kept on the order, encrypted
 * with a key derived from the signing secret (a database copy alone can't read it), and the page proves it is the
 * buyer's with a random reveal token whose hash is stored at checkout. The first reveal deletes it.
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

/** The key's fingerprint is already taken (59 random bits: practically never). The caller picks a new key. */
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
  invalid: "That doesn't look like a license key. It looks like WTL-XXXX-XXXX-XXXX.",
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

/**
 * Spend one credit, atomically: one conditional UPDATE, so any number of parallel redemptions of the last credit
 * spend it once (the row lock serialises them and `remaining > 0` is re-checked). Returns the license after the
 * decrement, or null when the key is unknown, void or used up.
 */
export async function claimCredit(key: string): Promise<{ id: string; tier: LicenseTier; remaining: number; total: number } | null> {
  const db = await getDb();
  const res = await db.execute(sql`
    update licenses set remaining = remaining - 1
    where key_hash = ${hashLicenseKey(key)} and status = 'active' and remaining > 0
    returning id, tier, remaining, total`);
  const [row] = rowsOf<{ id: string; tier: LicenseTier; remaining: number; total: number }>(res);
  return row ? { ...row, remaining: Number(row.remaining), total: Number(row.total) } : null;
}

/**
 * Give a credit back after a redemption that couldn't start its report. Never above what the license still has the
 * right to (total minus reports taken back by refunds), never on a voided license.
 */
export async function restoreCredit(licenseId: string) {
  const db = await getDb();
  await db.execute(sql`
    update licenses set remaining = least(total - removed - (select count(*) from license_redemptions r where r.license_id = licenses.id)::int, remaining + 1)
    where id = ${licenseId} and status = 'active'`);
}

/** Record which report a credit paid for (report_id unique). false = this report already used a credit. */
export async function recordRedemption(licenseId: string, reportId: string, email: string) {
  const db = await getDb();
  const rows = await db
    .insert(schema.licenseRedemptions)
    .values({ licenseId, reportId, email: email.trim().toLowerCase() })
    .onConflictDoNothing({ target: schema.licenseRedemptions.reportId })
    .returning({ id: schema.licenseRedemptions.id });
  return rows.length > 0;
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
  const res = await db.execute(sql`
    update licenses set removed = ${target}, remaining = greatest(remaining - ${take}, 0),
      note = ${`Partly refunded: ${target} unused report${target === 1 ? "" : "s"} taken back.`}
    where id = ${l.id} and removed = ${l.removed} returning id`);
  return rowsOf(res).length ? "partial" : null;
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
    text: `Hi,\n\nThanks for buying the ${l.label}. Here is your license key:\n\n    ${x.key}\n\nIt's worth ${l.reports} ${name}s (${money(per)} each) and never expires while WhyThem operates. Use it on any website: yours, a client's, a competitor you're evaluating.\n\nHow to use it:\n1. Go to ${appUrl}/checkout?tier=${l.tier} and enter the website.\n2. On the "Review and pay" step, choose "Have a license key?" and paste the key.\n3. The report runs straight away (no payment) and the link goes to the email you enter there.\n\nCheck how many reports are left, and which websites used it: ${appUrl}/license (paste the key).\n\nKeep the key private: anyone who has it can run reports with it. Share it only with your team or a client you want to give reports to. We store only a fingerprint of it, so we can't show it again; this email is your copy.\n\nUnused reports are refundable within 14 days of purchase: just reply.\n\nThanks,\nWhyThem`,
  };
}
