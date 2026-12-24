import "server-only";
import crypto from "node:crypto";
import { and, desc, eq, gte, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, friendReferralsOn, isProd } from "@/lib/env";
import { isFreeMailDomain } from "@/lib/freemail";
import { isUniqueViolation } from "@/lib/db-errors";

/**
 * Friend referrals: a buyer shares whythem.dev/invite/<code>. Their friend gets FRIEND_RATE off a first Snapshot or Pro
 * Report; once the friend's order is past the refund window, the referrer gets a free re-run (never cash). Rules are
 * pure (friendDiscountBlock, rewardStatusFor) so they are unit-tested; the rest reads and writes the database.
 */
export const FRIEND_COOKIE = "wt_friend";
export const FRIEND_RE = /^[a-z0-9]{8}$/;
export const FRIEND_RATE = 0.2;
/** A reward unlocks this long after the friend paid: past the 7-day refund window, with a day's margin. */
export const REWARD_DELAY_DAYS = 8;
/** At most this many rewards per referrer in any CAP_WINDOW_DAYS. */
export const REWARD_CAP = 5;
export const CAP_WINDOW_DAYS = 30;
const DAY = 864e5;

/** Order states that are a real purchase (locally, without Stripe, dev orders stand in for them). */
const BOUGHT = (isProd ? ["paid", "partially_refunded", "refunded", "disputed"] : ["paid", "partially_refunded", "refunded", "disputed", "dev_unpaid"]) as string[];
/** Paid and kept (not refunded or disputed). */
const KEPT = (isProd ? ["paid", "partially_refunded"] : ["paid", "partially_refunded", "dev_unpaid"]) as string[];
/** The friend's order must still be in one of these when the reward is used. */
const REWARD_ORDER_OK = (isProd ? ["paid"] : ["paid", "dev_unpaid"]) as string[];

export const friendDiscountCents = (baseCents: number) => Math.round(baseCents * FRIEND_RATE);

export type FriendBlock =
  | "off"
  | "no_code"
  | "unknown_code"
  | "tier"
  | "existing_customer"
  | "self_email"
  | "self_domain"
  | "referrer_domain"
  | "referrer_unpaid";

const emailDomain = (email: string) => canonicalEmail(email).split("@")[1] ?? "";

/** Gmail ignores dots in the local part, and googlemail.com is the same mailbox. */
const GMAIL = ["gmail.com", "googlemail.com"];

/**
 * One mailbox, however it's written: lowercased, without a "+tag" (any provider), and for Gmail without dots in the
 * local part and on gmail.com. So ann+1@gmail.com and a.nn@googlemail.com are ann@gmail.com. Pure; mirrored in SQL
 * by canonicalEmailSql, so stored emails compare the same way.
 */
export function canonicalEmail(email: string): string {
  const e = email.trim().toLowerCase();
  const at = e.lastIndexOf("@");
  if (at < 0) return e;
  let local = e.slice(0, at).split("+")[0];
  let domain = e.slice(at + 1);
  if (GMAIL.includes(domain)) {
    local = local.replaceAll(".", "");
    domain = "gmail.com";
  }
  return `${local}@${domain}`;
}

/** canonicalEmail in SQL, for an email stored in a column or in order metadata. */
function canonicalEmailSql(expr: SQL) {
  const e = sql`lower(trim(${expr}))`;
  const local = sql`split_part(split_part(${e}, '@', 1), '+', 1)`;
  const domain = sql`split_part(${e}, '@', 2)`;
  return sql`(case when ${domain} in ('gmail.com', 'googlemail.com') then replace(${local}, '.', '') || '@gmail.com' else ${local} || '@' || ${domain} end)`;
}
const bareDomain = (d: string) => d.trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
const sameOrSub = (a: string, b: string) => !!a && !!b && (a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`));

/**
 * Why a friend discount must NOT apply, or null when it does. Pure. All must hold: the program is on, the order is a
 * Snapshot or Pro Report (not Done-for-you, an upgrade, a re-run or an agency pack), the buyer has never bought, the
 * buyer isn't the referrer (same email, or the same company email domain; free-mail domains don't count as a company),
 * the report isn't for a site the referrer already bought a report for (or the referrer's own company domain), and
 * the referrer has at least one paid, unrefunded order.
 */
export function friendDiscountBlock(x: {
  programOn: boolean;
  tier: string;
  dfy?: boolean;
  upgrade?: boolean;
  buyerEmail: string;
  reportDomain: string;
  buyerHasBought: boolean;
  referrer: { email: string; keptOrders: number; paidDomains: readonly string[] } | null | undefined;
}): FriendBlock | null {
  if (!x.programOn) return "off";
  if (x.referrer === undefined) return "no_code";
  if (x.referrer === null) return "unknown_code";
  if ((x.tier !== "snapshot" && x.tier !== "pro") || x.dfy || x.upgrade) return "tier";
  const buyer = canonicalEmail(x.buyerEmail);
  const ref = canonicalEmail(x.referrer.email);
  if (buyer && buyer === ref) return "self_email";
  const bd = emailDomain(buyer);
  const rd = emailDomain(ref);
  if (bd && bd === rd && !isFreeMailDomain(bd)) return "self_domain";
  const site = bareDomain(x.reportDomain);
  if (rd && !isFreeMailDomain(rd) && sameOrSub(site, rd)) return "referrer_domain";
  if (x.referrer.paidDomains.some((d) => sameOrSub(site, bareDomain(d)))) return "referrer_domain";
  if (x.buyerHasBought) return "existing_customer";
  if (x.referrer.keptOrders < 1) return "referrer_unpaid";
  return null;
}

/**
 * What a browser may learn about a friend quote. Deliberately coarse: anyone can get a wt_friend cookie from a public
 * invite link, so the precise reason (has this email bought before? did the referrer check this site?) stays on the
 * server, or the quote would answer those questions about other people.
 */
export type PublicFriendReason = "ok" | "off" | "no_code" | "tier" | "not_eligible";
export function publicFriendReason(b: FriendBlock | null): PublicFriendReason {
  if (!b) return "ok";
  if (b === "off" || b === "no_code" || b === "tier") return b;
  if (b === "unknown_code") return "no_code";
  return "not_eligible";
}

/** The one note for every eligibility rule, so it can't be used to tell them apart. */
export const FRIEND_NOT_ELIGIBLE_NOTE =
  "The friend discount doesn't apply to this order. It's for a first purchase, by someone other than the person who invited you, for a site they haven't already checked.";

/** What the checkout tells a buyer whose invite didn't give a discount (null: say nothing). */
export function friendBlockNote(b: FriendBlock | null): string | null {
  switch (publicFriendReason(b)) {
    case "not_eligible":
      return FRIEND_NOT_ELIGIBLE_NOTE;
    case "tier":
      return "The friend discount applies to a Snapshot or Pro Report only.";
    default:
      return null;
  }
}

/** The referrer behind a code, with what the discount rules need. */
async function referrerFor(code: string) {
  const db = await getDb();
  const [c] = await db.select().from(schema.customers).where(eq(schema.customers.refCode, code)).limit(1);
  if (!c) return null;
  const O = schema.orders;
  // Every customer row for the same mailbox (ann@ and ann+x@gmail.com are one person).
  const canon = canonicalEmail(c.email);
  const ids = await customerIdsFor(canon);
  const mine = or(inArray(O.customerId, ids.length ? ids : [c.id]), sql`${canonicalEmailSql(sql`${O.metadata}->>'email'`)} = ${canon}`);
  const orders = await db
    .select({ status: O.status, amount: O.amountCents, domain: sql<string | null>`${O.metadata}->>'domain'` })
    .from(O)
    .where(and(mine, inArray(O.status, BOUGHT)));
  return {
    id: c.id,
    email: c.email,
    keptOrders: orders.filter((o) => KEPT.includes(o.status) && (o.amount > 0 || o.status === "dev_unpaid")).length,
    paidDomains: [...new Set(orders.map((o) => o.domain).filter((d): d is string => !!d))],
  };
}

/** Customer ids whose email is this mailbox (`canon` from canonicalEmail). */
async function customerIdsFor(canon: string) {
  const db = await getDb();
  const C = schema.customers;
  const rows = await db.select({ id: C.id }).from(C).where(sql`${canonicalEmailSql(sql`${C.email}`)} = ${canon}`);
  return rows.map((r) => r.id);
}

/** Has this mailbox ever bought anything (any order that took money, refunded ones included)? ann+2@gmail.com is ann@gmail.com. */
export async function hasBought(email: string) {
  if (!email.trim()) return false;
  const canon = canonicalEmail(email);
  const db = await getDb();
  const O = schema.orders;
  const ids = await customerIdsFor(canon);
  const byEmail = sql`${canonicalEmailSql(sql`${O.metadata}->>'email'`)} = ${canon}`;
  const [o] = await db
    .select({ id: O.id })
    .from(O)
    .where(and(inArray(O.status, BOUGHT), ids.length ? or(inArray(O.customerId, ids), byEmail) : byEmail))
    .limit(1);
  return !!o;
}

/** `reason` is precise and stays on the server; send browsers `publicReason` (and `note`) only. */
export type FriendQuote = { discountCents: number | null; reason: FriendBlock | "ok"; publicReason: PublicFriendReason; note: string | null; code?: string };

/** The friend discount for a checkout (the same call prices the quote and the Stripe session, so they always match). */
export async function friendQuote(x: { code: string | undefined; email: string; domain: string; tier: string; dfy?: boolean; upgrade?: boolean; baseCents: number }): Promise<FriendQuote> {
  const code = x.code?.toLowerCase();
  const referrer = !code || !FRIEND_RE.test(code) ? undefined : await referrerFor(code);
  const block = friendDiscountBlock({
    programOn: friendReferralsOn(),
    tier: x.tier,
    dfy: x.dfy,
    upgrade: x.upgrade,
    buyerEmail: x.email,
    reportDomain: x.domain,
    buyerHasBought: referrer ? await hasBought(x.email) : false,
    referrer,
  });
  if (block) return { discountCents: null, reason: block, publicReason: publicFriendReason(block), note: friendBlockNote(block) };
  return { discountCents: friendDiscountCents(x.baseCents), reason: "ok", publicReason: "ok", note: null, code };
}

/** The customer row for an email (created if missing, e.g. for a report bought locally without Stripe). */
export async function customerFor(email: string) {
  const db = await getDb();
  const e = email.trim().toLowerCase();
  const [c] = await db
    .insert(schema.customers)
    .values({ email: e })
    .onConflictDoUpdate({ target: schema.customers.email, set: { email: sql`excluded.email` } })
    .returning();
  return c;
}

/** A customer's friend code (8 lowercase characters, unique against customer and agency codes). Created on first use. */
export async function ensureFriendCode(customerId: string): Promise<string> {
  const db = await getDb();
  const C = schema.customers;
  const [c] = await db.select({ refCode: C.refCode }).from(C).where(eq(C.id, customerId));
  if (!c) throw new Error("customer not found");
  if (c.refCode) return c.refCode;
  for (let i = 0; i < 8; i++) {
    const code = Array.from(crypto.randomBytes(8), (b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
    const [agency] = await db.select({ id: schema.agencies.id }).from(schema.agencies).where(eq(schema.agencies.refCode, code)).limit(1);
    if (agency) continue;
    try {
      const set = await db
        .update(C)
        .set({ refCode: code })
        .where(and(eq(C.id, customerId), sql`${C.refCode} is null`))
        .returning({ refCode: C.refCode });
      if (set[0]?.refCode) return set[0].refCode;
      // Someone else set it meanwhile (two tabs): use theirs.
      const [now] = await db.select({ refCode: C.refCode }).from(C).where(eq(C.id, customerId));
      if (now?.refCode) return now.refCode;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new Error("could not create a friend code");
}

export const inviteUrl = (code: string) => `https://www.whythem.dev/invite/${code}`;

/* ---------------------------------------- Rewards ---------------------------------------- */

type Reward = typeof schema.referralRewards.$inferSelect;
export type RewardView = { id: string; state: "pending" | "ready" | "used" | "void" | "capped"; grantAfter: Date; createdAt: Date };

/** How a reward reads to its owner. Pure: `orderStatus` is the friend's order now. */
export function rewardStatusFor(r: Pick<Reward, "status" | "grantAfter">, orderStatus: string | null, now = Date.now()): RewardView["state"] {
  if (r.status === "redeemed") return "used";
  if (r.status === "void") return "void";
  if (r.status === "capped") return "capped";
  if (!orderStatus || !REWARD_ORDER_OK.includes(orderStatus)) return orderStatus && ["refunded", "partially_refunded", "disputed"].includes(orderStatus) ? "void" : "pending";
  return new Date(r.grantAfter).getTime() <= now ? "ready" : "pending";
}

/** A referrer's rewards, newest first. */
export async function rewardsFor(customerId: string, now = Date.now()): Promise<RewardView[]> {
  const db = await getDb();
  const W = schema.referralRewards;
  const rows = await db
    .select({ id: W.id, status: W.status, grantAfter: W.grantAfter, createdAt: W.createdAt, orderStatus: schema.orders.status })
    .from(W)
    .leftJoin(schema.orders, eq(schema.orders.id, W.orderId))
    .where(eq(W.referrerCustomerId, customerId))
    .orderBy(desc(W.createdAt))
    .limit(50);
  return rows.map((r) => ({ id: r.id, state: rewardStatusFor(r, r.orderStatus, now), grantAfter: r.grantAfter, createdAt: r.createdAt }));
}

/** Rewards ready to use now: pending, past grant_after, and the friend's order still paid. Oldest first. */
export async function readyRewards(customerId: string, now = new Date()) {
  const db = await getDb();
  const W = schema.referralRewards;
  return db
    .select({ id: W.id })
    .from(W)
    .innerJoin(schema.orders, eq(schema.orders.id, W.orderId))
    .where(and(eq(W.referrerCustomerId, customerId), eq(W.status, "pending"), lte(W.grantAfter, now), inArray(schema.orders.status, REWARD_ORDER_OK)))
    .orderBy(W.grantAfter);
}

/**
 * Use a reward for a re-run, in ONE conditional UPDATE: only a reward that is still pending, past grant_after and
 * whose order is still paid is marked redeemed, so parallel clicks (or two tabs) redeem it once. And only one reward
 * per re-run: the UPDATE skips a child another reward already paid for, and the unique index on redeemed_report_id
 * settles a tie between two rewards claimed at the same instant (the loser gets false, its reward stays pending).
 */
export async function claimReward(rewardId: string, childReportId: string): Promise<boolean> {
  const db = await getDb();
  const W = schema.referralRewards;
  try {
    const won = await db
      .update(W)
      .set({ status: "redeemed", redeemedReportId: childReportId })
      .where(
        and(
          eq(W.id, rewardId),
          eq(W.status, "pending"),
          lte(W.grantAfter, sql`now()`),
          sql`exists (select 1 from orders o where o.id = ${W.orderId} and o.status in (${sql.join(
            REWARD_ORDER_OK.map((s) => sql`${s}`),
            sql`, `,
          )}))`,
          sql`not exists (select 1 from referral_rewards w2 where w2.redeemed_report_id = ${childReportId})`,
        ),
      )
      .returning({ id: W.id });
    return won.length > 0;
  } catch (e) {
    if (isUniqueViolation(e)) return false; // another reward won this re-run
    throw e;
  }
}

/** Has a reward already paid for this re-run child (the winner of a parallel redemption)? */
export async function rewardFor(childReportId: string) {
  const db = await getDb();
  const [w] = await db.select({ id: schema.referralRewards.id }).from(schema.referralRewards).where(eq(schema.referralRewards.redeemedReportId, childReportId)).limit(1);
  return w ?? null;
}

/**
 * After a friend's order is paid: record the referrer's reward (pending until paidAt + REWARD_DELAY_DAYS, or capped
 * past REWARD_CAP in CAP_WINDOW_DAYS) and tell them. Idempotent (order_id is unique). Self-referrals found only now
 * (Stripe's email differs from the form) earn nothing.
 */
export async function recordFriendReward(order: { id: string; customerId: string | null; paidAt: Date | null; metadata: unknown }, buyerEmail: string, now = Date.now()) {
  const meta = (order.metadata ?? {}) as { friendRef?: string; domain?: string };
  const code = meta.friendRef;
  if (!code || !FRIEND_RE.test(code) || !friendReferralsOn()) return null;
  const db = await getDb();
  const [ref] = await db.select().from(schema.customers).where(eq(schema.customers.refCode, code)).limit(1);
  if (!ref) return null;
  const buyer = canonicalEmail(buyerEmail);
  const self =
    order.customerId === ref.id ||
    buyer === canonicalEmail(ref.email) ||
    (emailDomain(buyer) === emailDomain(ref.email) && !isFreeMailDomain(emailDomain(buyer)));
  if (self) return null;
  const W = schema.referralRewards;
  const [recent] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(W)
    .where(and(eq(W.referrerCustomerId, ref.id), inArray(W.status, ["pending", "redeemed"]), gte(W.createdAt, new Date(now - CAP_WINDOW_DAYS * DAY))));
  const capped = (recent?.n ?? 0) >= REWARD_CAP;
  const grantAfter = new Date((order.paidAt ? new Date(order.paidAt).getTime() : now) + REWARD_DELAY_DAYS * DAY);
  const inserted = await db
    .insert(W)
    .values({ referrerCustomerId: ref.id, orderId: order.id, status: capped ? "capped" : "pending", grantAfter })
    .onConflictDoNothing({ target: W.orderId })
    .returning();
  if (!inserted.length) return null;
  return { reward: inserted[0], referrer: ref, capped };
}

/** The email a referrer gets when a friend buys (sent through sendMarketing by the caller). */
export function rewardEmail(x: { capped: boolean; grantAfter: Date; referHref: string | null }) {
  const day = x.grantAfter.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
  const link = x.referHref ? `\n\nSee your rewards: ${x.referHref}` : "";
  if (x.capped) {
    return {
      subject: "Someone you referred bought a report",
      text: `Someone you referred bought a report. Thank you!\n\nYou've already earned ${REWARD_CAP} free re-runs in the last ${CAP_WINDOW_DAYS} days, the most we give in a month, so this one doesn't add another.${link}`,
    };
  }
  return {
    subject: "Someone you referred bought a report",
    text: `Someone you referred bought a report. Your free re-run unlocks on ${day} if they keep it.\n\nWe'll ask the same questions again on every engine and compare the answers with your latest report.${link}`,
  };
}

/** The referrer's /refer page (their newest paid, complete report), for emails. */
export async function referHrefFor(email: string) {
  const db = await getDb();
  const R = schema.reports;
  const [r] = await db
    .select({ id: R.id, token: R.accessToken })
    .from(R)
    .innerJoin(schema.orders, eq(schema.orders.id, R.orderId))
    .where(and(sql`lower(${R.email}) = ${email.trim().toLowerCase()}`, eq(R.status, "complete"), sql`${R.agencyId} is null`, inArray(schema.orders.status, KEPT)))
    .orderBy(desc(R.completedAt))
    .limit(1);
  return r ? `${appUrl}/refer?r=${r.id}&t=${encodeURIComponent(r.token)}` : null;
}

/** A refund or dispute on the friend's order voids its unredeemed reward ("if they keep it"). */
export async function voidFriendRewards(orderId: string) {
  const db = await getDb();
  const W = schema.referralRewards;
  const [o] = await db.select({ status: schema.orders.status }).from(schema.orders).where(eq(schema.orders.id, orderId));
  if (!o || !["refunded", "partially_refunded", "disputed"].includes(o.status)) return 0;
  const res = await db
    .update(W)
    .set({ status: "void" })
    .where(and(eq(W.orderId, orderId), inArray(W.status, ["pending", "capped"])))
    .returning({ id: W.id });
  return res.length;
}

/** For /admin: every reward with its code, referrer and order. */
export async function allRewards(limit = 100) {
  const db = await getDb();
  const W = schema.referralRewards;
  return db
    .select({
      id: W.id,
      status: W.status,
      grantAfter: W.grantAfter,
      createdAt: W.createdAt,
      orderId: W.orderId,
      code: schema.customers.refCode,
      referrer: schema.customers.email,
      orderStatus: schema.orders.status,
      amountCents: schema.orders.amountCents,
      redeemedReportId: W.redeemedReportId,
    })
    .from(W)
    .leftJoin(schema.customers, eq(schema.customers.id, W.referrerCustomerId))
    .leftJoin(schema.orders, eq(schema.orders.id, W.orderId))
    .orderBy(desc(W.createdAt))
    .limit(limit);
}
