/**
 * Friend referrals: the discount rules (pure), quotes, rewards on payment (pending, capped), voiding on refund, the
 * kill switch, and single redemption of a free re-run even with parallel clicks. Real embedded Postgres (PGlite).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-friend-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.FRIEND_REFERRALS;
  return d;
});
const mocks = vi.hoisted(() => ({ alerts: [] as string[], kickoffs: [] as string[], marketing: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/email", () => ({
  sendAdminAlert: vi.fn(async (subject: string) => void mocks.alerts.push(subject)),
  sendAgencyWelcome: vi.fn(async () => {}),
  sendGenerating: vi.fn(async () => {}),
  sendMarketing: vi.fn(async (to: string, subject: string, text: string) => void mocks.marketing.push({ to, subject, text })),
}));
vi.mock("@/lib/reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/reports")>()),
  kickoff: vi.fn(async (id: string) => void mocks.kickoffs.push(id)),
  track: vi.fn(async () => {}),
}));
vi.mock("@/lib/contextdev", () => ({ brandByDomain: vi.fn(async () => null), brandLogo: () => undefined, brandPrimaryColor: () => undefined }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import {
  FRIEND_NOT_ELIGIBLE_NOTE,
  REWARD_CAP,
  canonicalEmail,
  claimReward,
  customerFor,
  ensureFriendCode,
  friendDiscountBlock,
  friendBlockNote,
  friendQuote,
  hasBought,
  publicFriendReason,
  rewardStatusFor,
} from "@/lib/friend-referral";
import { onCheckoutCompleted, onDispute, onRefund } from "@/lib/fulfill";
import { rerunCheckout } from "@/app/api/checkout/rerun";
import { POST as checkoutPOST } from "@/app/api/checkout/route";
import { POST as quotePOST } from "@/app/api/checkout/quote/route";
import { liveSlots } from "@/lib/slots";
import { quotedProductCents } from "@/lib/money";
import { recoveryEmail } from "@/lib/nurture";

const DAY = 864e5;

/* ---------------------------------------------- pure ---------------------------------------------- */

describe("friendDiscountBlock (pure)", () => {
  const referrer = { email: "ann@acme.com", keptOrders: 1, paidDomains: ["acme.com"] };
  const base = { programOn: true, tier: "pro", buyerEmail: "bob@beta.io", reportDomain: "beta.io", buyerHasBought: false, referrer };
  it("applies to a first Snapshot or Pro Report by someone else", () => {
    expect(friendDiscountBlock(base)).toBeNull();
    expect(friendDiscountBlock({ ...base, tier: "snapshot" })).toBeNull();
    // Free-mail addresses on both sides are different people, not one company.
    expect(friendDiscountBlock({ ...base, buyerEmail: "bob@gmail.com", referrer: { ...referrer, email: "ann@gmail.com" } })).toBeNull();
  });
  it("needs the program on and a known code", () => {
    expect(friendDiscountBlock({ ...base, programOn: false })).toBe("off");
    expect(friendDiscountBlock({ ...base, referrer: undefined })).toBe("no_code");
    expect(friendDiscountBlock({ ...base, referrer: null })).toBe("unknown_code");
  });
  it("never on Done-for-you, upgrades, re-runs or agency packs", () => {
    expect(friendDiscountBlock({ ...base, dfy: true })).toBe("tier");
    expect(friendDiscountBlock({ ...base, upgrade: true })).toBe("tier");
    expect(friendDiscountBlock({ ...base, tier: "rerun" })).toBe("tier");
    expect(friendDiscountBlock({ ...base, tier: "agency10" })).toBe("tier");
  });
  it("refuses self-referrals: same email, same company domain, the referrer's own or already-checked sites", () => {
    expect(friendDiscountBlock({ ...base, buyerEmail: "ANN@acme.com" })).toBe("self_email");
    expect(friendDiscountBlock({ ...base, buyerEmail: "colleague@acme.com" })).toBe("self_domain");
    expect(friendDiscountBlock({ ...base, buyerEmail: "ann.private@gmail.com", reportDomain: "acme.com" })).toBe("referrer_domain");
    expect(friendDiscountBlock({ ...base, buyerEmail: "x@gmail.com", reportDomain: "shop.acme.com" })).toBe("referrer_domain");
    expect(friendDiscountBlock({ ...base, referrer: { ...referrer, paidDomains: ["acme.com", "beta.io"] } })).toBe("referrer_domain");
  });
  it("first purchase only, and only from a referrer who paid and kept a report", () => {
    expect(friendDiscountBlock({ ...base, buyerHasBought: true })).toBe("existing_customer");
    expect(friendDiscountBlock({ ...base, referrer: { ...referrer, keptOrders: 0 } })).toBe("referrer_unpaid");
  });
});

describe("canonicalEmail (pure)", () => {
  it("treats +tags (any provider) and Gmail dots and googlemail.com as the same mailbox", () => {
    expect(canonicalEmail("ann+1@gmail.com")).toBe("ann@gmail.com");
    expect(canonicalEmail("a.nn@gmail.com")).toBe("ann@gmail.com");
    expect(canonicalEmail(" A.Nn+promo@GoogleMail.com ")).toBe("ann@gmail.com");
    expect(canonicalEmail("ann+x@acme.com")).toBe("ann@acme.com");
    // Dots matter elsewhere.
    expect(canonicalEmail("a.nn@acme.com")).toBe("a.nn@acme.com");
  });
  it("blocks a Gmail referrer's own +tag or dotted address as a self-referral", () => {
    const referrer = { email: "ann@gmail.com", keptOrders: 1, paidDomains: ["ann-shop.com"] };
    const base = { programOn: true, tier: "snapshot", reportDomain: "new-site.com", buyerHasBought: false, referrer };
    expect(friendDiscountBlock({ ...base, buyerEmail: "ann+1@gmail.com" })).toBe("self_email");
    expect(friendDiscountBlock({ ...base, buyerEmail: "a.nn@gmail.com" })).toBe("self_email");
    expect(friendDiscountBlock({ ...base, buyerEmail: "ann.other@gmail.com" })).toBeNull();
  });
});

describe("what the browser learns (pure)", () => {
  it("merges every eligibility rule into one coarse reason with one note", () => {
    for (const b of ["existing_customer", "self_email", "self_domain", "referrer_domain", "referrer_unpaid"] as const) {
      expect(publicFriendReason(b)).toBe("not_eligible");
      expect(friendBlockNote(b)).toBe(FRIEND_NOT_ELIGIBLE_NOTE);
    }
    expect(publicFriendReason(null)).toBe("ok");
    expect(publicFriendReason("tier")).toBe("tier");
    expect(publicFriendReason("off")).toBe("off");
    expect(publicFriendReason("unknown_code")).toBe("no_code");
  });
});

describe("rewardStatusFor (pure)", () => {
  const now = Date.now();
  it("is pending until grant_after, then ready while the friend's order is still paid", () => {
    expect(rewardStatusFor({ status: "pending", grantAfter: new Date(now + DAY) }, "paid", now)).toBe("pending");
    expect(rewardStatusFor({ status: "pending", grantAfter: new Date(now - DAY) }, "paid", now)).toBe("ready");
    expect(rewardStatusFor({ status: "pending", grantAfter: new Date(now - DAY) }, "refunded", now)).toBe("void");
    expect(rewardStatusFor({ status: "redeemed", grantAfter: new Date(now - DAY) }, "paid", now)).toBe("used");
    expect(rewardStatusFor({ status: "void", grantAfter: new Date(now - DAY) }, "paid", now)).toBe("void");
    expect(rewardStatusFor({ status: "capped", grantAfter: new Date(now - DAY) }, "paid", now)).toBe("capped");
  });
});

/* -------------------------------------------- database -------------------------------------------- */

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
let n = 0;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;
const fakeStripe = { paymentIntents: { retrieve: async () => ({ latest_charge: null }) } } as unknown as Stripe;

/** A referrer with a paid, complete Pro report (whose included re-run has expired) and a friend code. */
async function referrer() {
  const id = uid();
  const email = `ann-${id}@acme-${id}.com`;
  const domain = `acme-${id}.com`;
  const c = await customerFor(email);
  const done = new Date(Date.now() - 70 * DAY);
  const [o] = await db
    .insert(schema.orders)
    .values({ tier: "pro", customerId: c.id, amountCents: 4900, status: "paid", paidAt: done, metadata: { email, domain, kind: "pro" } })
    .returning();
  const [r] = await db
    .insert(schema.reports)
    .values({ kind: "pro", domain, email, status: "complete", accessToken: `tok-${id}-long`, orderId: o.id, completedAt: done, createdAt: done, competitors: [{ key: "r", name: "R", domain: "r.com" }] })
    .returning();
  await db.insert(schema.prompts).values(Array.from({ length: 5 }, (_, i) => ({ reportId: r.id, text: `question ${i}`, intent: "recommendation", position: i })));
  const code = await ensureFriendCode(c.id);
  return { customer: c, email, domain, code, report: r };
}

/** The friend's paid order through the webhook (with the friend code recorded at checkout). */
async function friendPays(code: string, opts: { email?: string; paidDaysAgo?: number } = {}) {
  const email = opts.email ?? `friend-${uid()}@beta-${uid()}.io`;
  const [r] = await db.insert(schema.reports).values({ kind: "snapshot", domain: `beta-${uid()}.io`, email, status: "awaiting_payment", accessToken: `tok-${uid()}-long` }).returning();
  const [o] = await db
    .insert(schema.orders)
    .values({ tier: "snapshot", reportId: r.id, amountCents: 720, metadata: { email, domain: r.domain, kind: "snapshot", listCents: 900, friendRef: code, friendDiscountCents: 180 } })
    .returning();
  const pi = `pi_${uid()}`;
  await onCheckoutCompleted(fakeStripe, {
    id: `cs_${uid()}`,
    metadata: { orderId: o.id },
    payment_status: "paid",
    amount_total: 720,
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
    currency: "usd",
    livemode: false,
    payment_intent: pi,
    customer_details: { email },
    customer: null,
  } as unknown as Stripe.Checkout.Session);
  if (opts.paidDaysAgo) await db.update(schema.orders).set({ paidAt: new Date(Date.now() - opts.paidDaysAgo * DAY) }).where(eq(schema.orders.id, o.id));
  const [w] = await db.select().from(schema.referralRewards).where(eq(schema.referralRewards.orderId, o.id));
  return { order: o, reward: w, pi, email };
}
const unlock = (id: string) => db.update(schema.referralRewards).set({ grantAfter: new Date(Date.now() - DAY) }).where(eq(schema.referralRewards.id, id));

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-friend-")) fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.alerts.length = 0;
  mocks.kickoffs.length = 0;
  mocks.marketing.length = 0;
});
afterEach(() => {
  delete process.env.FRIEND_REFERRALS;
});

describe("friend codes and quotes", () => {
  it("gives each customer one 8-character lowercase code", async () => {
    const a = await referrer();
    expect(a.code).toMatch(/^[a-z0-9]{8}$/);
    expect(await ensureFriendCode(a.customer.id)).toBe(a.code);
  });

  it("quotes 20% of the base price for a new buyer, and nothing for self-referrals or past buyers", async () => {
    const a = await referrer();
    const q = (email: string, domain = `new-${uid()}.com`, tier = "pro") => friendQuote({ code: a.code, email, domain, tier, baseCents: 4900 });
    expect((await q("bob@somewhere.org")).discountCents).toBe(980);
    expect((await q(a.email)).reason).toBe("self_email");
    expect((await q(`colleague@${a.email.split("@")[1]}`)).reason).toBe("self_domain");
    expect((await q("bob@gmail.com", a.domain)).reason).toBe("referrer_domain");
    expect((await q(a.email.toUpperCase(), "x.com", "snapshot")).discountCents).toBeNull();
    // A buyer who already paid for anything isn't a first purchase.
    const buyer = `repeat-${uid()}@other.org`;
    await db.insert(schema.orders).values({ tier: "snapshot", amountCents: 900, status: "paid", metadata: { email: buyer, domain: "other.org" } });
    expect((await q(buyer)).reason).toBe("existing_customer");
    expect((await friendQuote({ code: "zzzzzzzz", email: "bob@x.org", domain: "x.org", tier: "pro", baseCents: 4900 })).reason).toBe("unknown_code");
    // The browser only ever gets the coarse reason.
    const blocked = await q(buyer);
    expect(blocked.publicReason).toBe("not_eligible");
    expect(blocked.note).toBe(FRIEND_NOT_ELIGIBLE_NOTE);
    expect((await q(a.email)).publicReason).toBe("not_eligible");
  });

  it("a Gmail referrer can't self-refer with +tags or dots, and a past buyer can't buy again as a 'first purchase'", async () => {
    const id = uid();
    const email = `ann${id}@gmail.com`;
    const c = await customerFor(email);
    await db.insert(schema.orders).values({ tier: "pro", customerId: c.id, amountCents: 4900, status: "paid", paidAt: new Date(), metadata: { email, domain: `ann-${id}.com` } });
    const code = await ensureFriendCode(c.id);
    const q = (e: string) => friendQuote({ code, email: e, domain: `new-${uid()}.com`, tier: "snapshot", baseCents: 900 });
    expect((await q(`ann${id}+x@gmail.com`)).reason).toBe("self_email");
    expect((await q(`a.nn${id}@googlemail.com`)).reason).toBe("self_email");
    // A different person on Gmail still gets it.
    expect((await q(`bob${id}@gmail.com`)).discountCents).toBe(180);
    // bob bought once (stored as written); bob+2 and b.ob are the same mailbox.
    await db.insert(schema.orders).values({ tier: "snapshot", amountCents: 900, status: "paid", metadata: { email: `Bob${id}@gmail.com`, domain: "bob.io" } });
    expect(await hasBought(`bob${id}+2@gmail.com`)).toBe(true);
    expect(await hasBought(`b.ob${id}@gmail.com`)).toBe(true);
    expect((await q(`bob${id}+2@gmail.com`)).reason).toBe("existing_customer");
    // Bought only under a customer row with a +tag address (no email in the order's metadata).
    const tagged = await customerFor(`carl${id}+shop@gmail.com`);
    await db.insert(schema.orders).values({ tier: "snapshot", customerId: tagged.id, amountCents: 900, status: "paid", metadata: {} });
    expect(await hasBought(`carl${id}@gmail.com`)).toBe(true);
    expect(await hasBought(`dora${id}@gmail.com`)).toBe(false);
  });

  it("FRIEND_REFERRALS=off removes the discount and stops new rewards", async () => {
    const a = await referrer();
    process.env.FRIEND_REFERRALS = "off";
    expect((await friendQuote({ code: a.code, email: "bob@x.org", domain: "x.org", tier: "pro", baseCents: 4900 })).discountCents).toBeNull();
    const f = await friendPays(a.code);
    expect(f.reward).toBeUndefined();
    expect(mocks.marketing).toHaveLength(0);
  });
});

describe("rewards", () => {
  it("records a pending reward unlocking 8 days after payment, and emails the referrer once", async () => {
    const a = await referrer();
    const f = await friendPays(a.code);
    expect(f.reward.status).toBe("pending");
    expect(f.reward.referrerCustomerId).toBe(a.customer.id);
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, f.order.id));
    expect(f.reward.grantAfter.getTime() - o.paidAt!.getTime()).toBe(8 * DAY);
    expect(mocks.marketing).toHaveLength(1);
    expect(mocks.marketing[0].to).toBe(a.email);
    expect(mocks.marketing[0].text).toMatch(/^Someone you referred bought a report\. Your free re-run unlocks on \w+ \d+ if they keep it\./);
    // No agency commission on a friend-discounted order.
    expect(await db.select().from(schema.costLedger).where(eq(schema.costLedger.orderId, f.order.id))).toHaveLength(0);
  });

  it("caps at 5 rewards in 30 days", async () => {
    const a = await referrer();
    const statuses = [];
    for (let i = 0; i < REWARD_CAP + 1; i++) statuses.push((await friendPays(a.code)).reward.status);
    expect(statuses).toEqual([...Array(REWARD_CAP).fill("pending"), "capped"]);
    expect(mocks.marketing.at(-1)?.text).toContain("doesn't add another");
  });

  it("earns nothing when Stripe's email turns out to be the referrer's own", async () => {
    const a = await referrer();
    const f = await friendPays(a.code, { email: a.email });
    expect(f.reward).toBeUndefined();
    // ...also written with a +tag.
    const [local, domain] = a.email.split("@");
    const g = await friendPays(a.code, { email: `${local}+again@${domain}` });
    expect(g.reward).toBeUndefined();
  });

  it("a refund or a dispute of the friend's order voids the unredeemed reward", async () => {
    const a = await referrer();
    const f = await friendPays(a.code);
    await onRefund(null, { payment_intent: f.pi, amount_refunded: 720, amount: 720 } as unknown as Stripe.Charge);
    const [w] = await db.select().from(schema.referralRewards).where(eq(schema.referralRewards.id, f.reward.id));
    expect(w.status).toBe("void");
    const g = await friendPays(a.code);
    await onDispute(null, { id: `dp_${uid()}`, status: "needs_response", amount: 720, payment_intent: g.pi, balance_transactions: [] } as unknown as Stripe.Dispute);
    const [w2] = await db.select().from(schema.referralRewards).where(eq(schema.referralRewards.id, g.reward.id));
    expect(w2.status).toBe("void");
  });
});

/** A minimal NextRequest for the route handlers: a JSON body, the invite cookie, a random client IP. */
function req(body: unknown, friend?: string) {
  const ip = `10.${n % 250}.${(n * 7) % 250}.${(n++ * 13) % 250}`;
  return {
    json: async () => body,
    cookies: { get: (k: string) => (k === "wt_friend" && friend ? { value: friend } : undefined) },
    headers: new Headers({ "x-forwarded-for": ip }),
  } as unknown as Parameters<typeof checkoutPOST>[0];
}

describe("checkout with a friend invite", () => {
  async function draft(email: string) {
    const [r] = await db.insert(schema.reports).values({ kind: "pro", domain: `site-${uid()}.com`, email, status: "draft", accessToken: `tok-${uid()}-long` }).returning();
    return r;
  }
  const body = (r: { id: string; accessToken: string; domain: string }, email: string, friendCents?: number) => ({
    tier: "pro",
    reportId: r.id,
    token: r.accessToken,
    email,
    prompts: Array.from({ length: 3 }, (_, i) => ({ text: `a question number ${i}`, intent: "recommendation" })),
    competitors: [{ name: "Rival", domain: "rival.com" }],
    ...(friendCents === undefined ? {} : { friendCents }),
  });

  it("the quote tells the browser only a coarse reason", async () => {
    const a = await referrer();
    const self = await (await quotePOST(req({ email: a.email, domain: `x-${uid()}.com`, tier: "pro" }, a.code))).json();
    expect(self).toEqual({ discountCents: null, reason: "not_eligible", note: FRIEND_NOT_ELIGIBLE_NOTE });
    const sawSite = await (await quotePOST(req({ email: `bob-${uid()}@other.org`, domain: a.domain, tier: "pro" }, a.code))).json();
    expect(sawSite.reason).toBe("not_eligible");
    const ok = await (await quotePOST(req({ email: `bob-${uid()}@other.org`, domain: `new-${uid()}.com`, tier: "pro" }, a.code))).json();
    expect(ok.reason).toBe("ok");
    expect(ok.discountCents).toBe(Math.round((await liveSlots()).pro.priceCents * 0.2));
  });

  it("refuses to charge a total the page didn't show (409 with the right discount), then charges it", async () => {
    const a = await referrer();
    const email = `bob-${uid()}@other.org`;
    const r = await draft(email);
    const pro = (await liveSlots()).pro.priceCents;
    const off = Math.round(pro * 0.2);
    // The page showed no discount (its quote failed), but the server would give one.
    const res = await checkoutPOST(req(body(r, email, 0), a.code));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "price_changed", friend: { discountCents: off, reason: "ok" } });
    expect(await db.select().from(schema.orders).where(eq(schema.orders.reportId, r.id))).toHaveLength(0);
    // The page showed a discount the server won't give (no invite cookie any more).
    const r2 = await draft(`carl-${uid()}@other.org`);
    expect((await checkoutPOST(req(body(r2, r2.email!, off)))).status).toBe(409);
    // Totals agree: the order is the discounted total, with the list price and the friend discount kept apart.
    const ok = await checkoutPOST(req(body(r, email, off), a.code));
    expect(ok.status).toBe(200);
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.reportId, r.id));
    expect(o.amountCents).toBe(pro - off);
    expect(o.metadata).toMatchObject({ listCents: pro, friendDiscountCents: off, friendRef: a.code });
    // Checkout recovery must compare today's price with the quoted product price, not the discounted total
    // (lib/nurture is another stream's file: it should pass quotedProductCents, as here).
    const slots = await liveSlots();
    const fixed = recoveryEmail(1, { what: "report", url: "https://x", tier: "pro", amountCents: quotedProductCents(o, 3900), addons: [] }, slots);
    expect(fixed.text).not.toContain("Prices have gone up");
  });
});

describe("free re-run with a reward", () => {
  it("falls back to the paid flow when no reward is ready (still pending)", async () => {
    const a = await referrer();
    await friendPays(a.code);
    const res = await rerunCheckout({ rerunOf: a.report.id, token: a.report.accessToken, credit: true });
    expect(res.status).toBe(200);
    const child = (await db.select().from(schema.reports).where(eq(schema.reports.parentReportId, a.report.id)))[0];
    const [paid] = await db.select().from(schema.orders).where(eq(schema.orders.reportId, child.id));
    expect(paid.amountCents).toBe(3900); // the $39 path (dev_unpaid locally)
    expect(paid.status).toBe("dev_unpaid");
  });

  it("starts a $0 re-run exactly once, even with parallel clicks", async () => {
    const a = await referrer();
    const f = await friendPays(a.code);
    await unlock(f.reward.id);
    mocks.kickoffs.length = 0; // the friend's own report was queued above
    const results = await Promise.all(Array.from({ length: 4 }, () => rerunCheckout({ rerunOf: a.report.id, token: a.report.accessToken, credit: true })));
    expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    const children = await db.select().from(schema.reports).where(eq(schema.reports.parentReportId, a.report.id));
    expect(children).toHaveLength(1);
    expect(children[0].status).toBe("queued");
    const orders = await db.select().from(schema.orders).where(eq(schema.orders.reportId, children[0].id));
    const real = orders.filter((o) => ["paid", "dev_unpaid"].includes(o.status));
    expect(real).toHaveLength(1);
    expect(real[0].amountCents).toBe(0);
    expect(real[0].metadata).toMatchObject({ rewardId: f.reward.id, kind: "pro" });
    expect(children[0].orderId).toBe(real[0].id);
    const [w] = await db.select().from(schema.referralRewards).where(eq(schema.referralRewards.id, f.reward.id));
    expect(w.status).toBe("redeemed");
    expect(w.redeemedReportId).toBe(children[0].id);
    expect(mocks.kickoffs).toEqual([children[0].id]);
  });

  it("two ready rewards and parallel clicks: one reward pays for one re-run, one $0 order, no duplicate-payment alert", async () => {
    const a = await referrer();
    const f1 = await friendPays(a.code);
    const f2 = await friendPays(a.code);
    await unlock(f1.reward.id);
    await unlock(f2.reward.id);
    mocks.kickoffs.length = 0;
    mocks.alerts.length = 0;
    const results = await Promise.all(Array.from({ length: 6 }, () => rerunCheckout({ rerunOf: a.report.id, token: a.report.accessToken, credit: true })));
    expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    const children = await db.select().from(schema.reports).where(eq(schema.reports.parentReportId, a.report.id));
    expect(children).toHaveLength(1);
    const rewards = await db.select().from(schema.referralRewards).where(eq(schema.referralRewards.referrerCustomerId, a.customer.id));
    expect(rewards.filter((w) => w.status === "redeemed")).toHaveLength(1);
    expect(rewards.filter((w) => w.status === "pending")).toHaveLength(1); // the other one is still there for next time
    const orders = await db.select().from(schema.orders).where(eq(schema.orders.reportId, children[0].id));
    expect(orders.filter((o) => o.amountCents === 0 && o.status === "paid")).toHaveLength(1);
    expect(orders.filter((o) => ["paid", "dev_unpaid"].includes(o.status))).toHaveLength(1);
    expect(mocks.alerts).toHaveLength(0);
    expect(mocks.kickoffs).toEqual([children[0].id]);
    // Two rewards can't point at the same re-run, even claimed directly.
    expect(await claimReward(rewards.find((w) => w.status === "pending")!.id, children[0].id)).toBe(false);
  });

  it("claimReward is a single conditional update: parallel claims win once; a refunded friend's reward can't be claimed", async () => {
    const a = await referrer();
    const f = await friendPays(a.code);
    await unlock(f.reward.id);
    const wins = await Promise.all(Array.from({ length: 5 }, (_, i) => claimReward(f.reward.id, `00000000-0000-4000-8000-00000000000${i}`)));
    expect(wins.filter(Boolean)).toHaveLength(1);
    const g = await friendPays(a.code);
    await unlock(g.reward.id);
    await db.update(schema.orders).set({ status: "refunded" }).where(eq(schema.orders.id, g.order.id));
    expect(await claimReward(g.reward.id, "00000000-0000-4000-8000-000000000009")).toBe(false);
  });
});
