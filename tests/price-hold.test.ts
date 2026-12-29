/**
 * Personal price holds and price-rise emails, against a real embedded Postgres (PGlite): a hold is created once per free
 * check, expires after 48 hours, is enforced by POST /api/checkout on the server only (wrong token, another site, an
 * expired hold or done-for-you all get the live price), a held-price order still counts as one real sale, and the
 * price-rise email goes at most once per person, with one hold (stored first) at the prices from just before the rise.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-hold-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  return d;
});
const mocks = vi.hoisted(() => ({ kickoffs: [] as string[], marketing: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  sendAdminAlert: vi.fn(async () => {}),
  sendAgencyWelcome: vi.fn(async () => {}),
  sendGenerating: vi.fn(async () => {}),
  sendMarketing: vi.fn(async (to: string, subject: string, text: string) => {
    mocks.marketing.push({ to, subject, text });
    return true;
  }),
}));
vi.mock("@/lib/reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/reports")>()),
  kickoff: vi.fn(async (id: string) => void mocks.kickoffs.push(id)),
}));
vi.mock("@/lib/contextdev", () => ({ brandByDomain: vi.fn(async () => null), brandLogo: () => undefined, brandPrimaryColor: () => undefined }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { CHECK_HOLD, HOLD_MS, activeHold, addHold, ensureCheckHold, holdsOf, newHold, verifiedHold } from "@/lib/price-hold";
import { POST as checkoutPOST } from "@/app/api/checkout/route";
import { onCheckoutCompleted } from "@/lib/fulfill";
import { liveSlots } from "@/lib/slots";
import { PRICE_RISE_HOLD, runNurture } from "@/lib/nurture";
import { sendMarketing } from "@/lib/email";
import { PRODUCT_NEWS_CONSENT_SINCE } from "@/lib/consent";

type DB = Awaited<ReturnType<typeof getDb>>;
let db: DB;
let n = 1;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;
const fakeStripe = { paymentIntents: { retrieve: async () => ({ latest_charge: null }) } } as unknown as Stripe;

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-hold-")) fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.marketing.length = 0;
});

/** A finished free check with an email (consent optional). */
async function teaser(opts: { email?: string | null; consent?: boolean; domain?: string; whiteLabel?: unknown; completedAt?: Date; consentAt?: Date | null } = {}) {
  const done = opts.completedAt ?? new Date();
  const [r] = await db
    .insert(schema.reports)
    .values({
      kind: "teaser",
      domain: opts.domain ?? `acme-${uid()}.com`,
      email: opts.email === undefined ? `ann-${uid()}@acme.io` : opts.email,
      marketingConsent: !!opts.consent,
      // Opted in under the current wording (covers price changes) unless a test says otherwise.
      consentAt: opts.consentAt === undefined ? (opts.consent ? new Date(Math.max(Date.now(), Date.parse(PRODUCT_NEWS_CONSENT_SINCE))) : null) : opts.consentAt,
      status: "complete",
      accessToken: `tok-${uid()}-long-enough`,
      completedAt: done,
      createdAt: done,
      whiteLabel: opts.whiteLabel ?? null,
    })
    .returning();
  return r;
}
const reload = async (id: string) => (await db.select().from(schema.reports).where(eq(schema.reports.id, id)))[0];

/** Real paid, live-mode Pro sales (what moves the ladder). */
async function paidPro(count: number) {
  await db.insert(schema.orders).values(Array.from({ length: count }, () => ({ tier: "pro", amountCents: 4900, status: "paid", livemode: true, paidAt: new Date(), metadata: { email: `buyer-${uid()}@b.io` } })));
}

async function draft(domain: string, email: string) {
  const [r] = await db.insert(schema.reports).values({ kind: "pro", domain, email, status: "draft", accessToken: `tok-${uid()}-long` }).returning();
  return r;
}
function req(body: unknown) {
  return {
    json: async () => body,
    cookies: { get: () => undefined },
    headers: new Headers({ "x-forwarded-for": `10.9.${n % 250}.${(n++ * 7) % 250}` }),
  } as unknown as Parameters<typeof checkoutPOST>[0];
}
const body = (r: { id: string; accessToken: string }, email: string, extra: Record<string, unknown> = {}) => ({
  tier: "pro",
  reportId: r.id,
  token: r.accessToken,
  email,
  prompts: Array.from({ length: 3 }, (_, i) => ({ text: `a buyer question ${i}`, intent: "recommendation" })),
  competitors: [{ name: "Rival", domain: "rival.com" }],
  ...extra,
});
async function orderFor(reportId: string) {
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.reportId, reportId));
  return o;
}

describe("free-check price hold", () => {
  it("is created once, at today's prices, for 48 hours, and never extended or reset", async () => {
    const t = await teaser();
    const now = Date.now();
    const live = await liveSlots();
    const h = await ensureCheckHold(t, now);
    expect(h).toMatchObject({ key: CHECK_HOLD, cents: { snapshot: live.snapshot.priceCents, pro: live.pro.priceCents } });
    expect(Date.parse(h!.expiresAt) - Date.parse(h!.heldAt)).toBe(HOLD_MS);
    // A reload (or a second email) a day later returns the same stored hold.
    const again = await ensureCheckHold(await reload(t.id), now + 24 * 3600e3);
    expect(again).toEqual(h);
    expect(holdsOf((await reload(t.id)).config)).toHaveLength(1);
    // Parallel calls store one.
    const t2 = await teaser();
    const [a, b] = await Promise.all([ensureCheckHold(t2, now), ensureCheckHold(t2, now + 5)]);
    expect(a).toEqual(b);
    expect(holdsOf((await reload(t2.id)).config)).toHaveLength(1);
  });

  it("only for finished, emailed, WhyThem-branded free checks", async () => {
    expect(await ensureCheckHold(await teaser({ email: null }))).toBeNull();
    expect(await ensureCheckHold(await teaser({ whiteLabel: { agencyName: "Agency" } }))).toBeNull();
    const running = await teaser();
    await db.update(schema.reports).set({ status: "running_engines" }).where(eq(schema.reports.id, running.id));
    expect(await ensureCheckHold(await reload(running.id))).toBeNull();
  });

  it("expires after 48 hours (the expiry itself is already out)", async () => {
    const t = await teaser();
    const h = (await ensureCheckHold(t))!;
    const config = (await reload(t.id)).config;
    expect(activeHold(config, Date.parse(h.expiresAt) - 1)).toEqual(h);
    expect(activeHold(config, Date.parse(h.expiresAt))).toBeNull();
  });
});

describe("checkout with a price hold (server-side only)", () => {
  // Hold first, at the starting prices; then 10 real Pro sales move the live Pro price up one step.
  let held: Awaited<ReturnType<typeof teaser>>;
  let startPro = 0;
  let livePro = 0;
  beforeAll(async () => {
    held = await teaser();
    const h = (await ensureCheckHold(held))!;
    startPro = h.cents.pro;
    const sold = (await liveSlots()).pro.sold;
    await paidPro(10 - (sold % 10));
    livePro = (await liveSlots()).pro.priceCents;
    expect(livePro).toBe(startPro + 3000);
  });

  it("charges the held price when it's lower, and records it on the order", async () => {
    const d = await draft(held.domain, held.email!);
    const res = await checkoutPOST(req(body(d, held.email!, { teaserId: held.id, teaserToken: held.accessToken })));
    expect(res.status).toBe(200);
    const o = await orderFor(d.id);
    expect(o.amountCents).toBe(startPro);
    expect(o.metadata).toMatchObject({ heldPrice: true, heldFrom: held.id, liveCents: livePro, listCents: startPro });
  });

  it("charges the live price for a wrong or borrowed token, another website, an expired hold, or done-for-you", async () => {
    const other = await teaser();
    const cases: [string, Record<string, unknown>, string?][] = [
      ["no teaser", {}],
      ["wrong token", { teaserId: held.id, teaserToken: "tok-not-the-right-one-xx" }],
      ["another teaser's token", { teaserId: held.id, teaserToken: other.accessToken }],
      ["hold of another website", { teaserId: held.id, teaserToken: held.accessToken }, `else-${uid()}.com`],
    ];
    for (const [name, extra, domain] of cases) {
      const d = await draft(domain ?? held.domain, held.email!);
      expect((await checkoutPOST(req(body(d, held.email!, extra)))).status, name).toBe(200);
      const o = await orderFor(d.id);
      expect(o.amountCents, name).toBe(livePro);
      expect((o.metadata as { heldPrice?: boolean }).heldPrice, name).toBeUndefined();
    }
    // Done-for-you is never held.
    const d = await draft(held.domain, held.email!);
    await checkoutPOST(req(body(d, held.email!, { dfy: true, teaserId: held.id, teaserToken: held.accessToken })));
    expect((await orderFor(d.id)).amountCents).toBe((await liveSlots()).dfy.priceCents);
    // An expired hold: same teaser, its stored expiry moved into the past.
    const exp = await teaser();
    const h = (await ensureCheckHold(exp))!;
    await db
      .update(schema.reports)
      .set({ config: { priceHolds: [{ ...h, cents: { snapshot: 900, pro: startPro }, expiresAt: new Date(Date.now() - 1000).toISOString() }] } })
      .where(eq(schema.reports.id, exp.id));
    expect(await verifiedHold({ teaserId: exp.id, teaserToken: exp.accessToken, domain: exp.domain })).toBeNull();
    const d2 = await draft(exp.domain, exp.email!);
    await checkoutPOST(req(body(d2, exp.email!, { teaserId: exp.id, teaserToken: exp.accessToken })));
    expect((await orderFor(d2.id)).amountCents).toBe(livePro);
  });

  it("charges the live price when it's not higher than the held one", async () => {
    const t = await teaser();
    await ensureCheckHold(t); // created now, at today's (raised) price
    const d = await draft(t.domain, t.email!);
    await checkoutPOST(req(body(d, t.email!, { teaserId: t.id, teaserToken: t.accessToken })));
    const o = await orderFor(d.id);
    expect(o.amountCents).toBe(livePro);
    expect((o.metadata as { heldPrice?: boolean }).heldPrice).toBeUndefined();
  });

  it("a held-price order, once paid, counts as exactly one real sale at what it paid", async () => {
    const d = await draft(held.domain, held.email!);
    await checkoutPOST(req(body(d, held.email!, { teaserId: held.id, teaserToken: held.accessToken })));
    const o = await orderFor(d.id);
    // As if it went through Stripe: pending, then the webhook (live mode).
    await db.update(schema.orders).set({ status: "pending" }).where(eq(schema.orders.id, o.id));
    const before = (await liveSlots()).pro.sold;
    await onCheckoutCompleted(fakeStripe, {
      id: `cs_${uid()}`,
      metadata: { orderId: o.id },
      payment_status: "paid",
      amount_total: startPro,
      total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
      currency: "usd",
      livemode: true,
      payment_intent: `pi_${uid()}`,
      customer_details: { email: held.email },
      customer: null,
    } as unknown as Stripe.Checkout.Session);
    const paid = await orderFor(d.id);
    expect(paid.status).toBe("paid");
    expect(paid.amountCents).toBe(startPro);
    expect((await liveSlots()).pro.sold).toBe(before + 1);
  });
});

describe("price-rise email", () => {
  /** Real paid Pro sales up to the next step, paid now, so the Pro price really rises now. Returns the price before. */
  async function proRisesNow() {
    const live = await liveSlots();
    await paidPro(10 - (live.pro.sold % 10));
    const after = await liveSlots();
    expect(after.pro.priceCents).toBe(live.pro.priceCents + 3000);
    return { before: live, after };
  }
  /** A consenting lead who checked `daysAgo` days ago, whose check hold (at `pro`) has run out. */
  async function lead(pro: number, snapshot: number, daysAgo = 3, o: Parameters<typeof teaser>[0] = {}) {
    const t = await teaser({ consent: true, completedAt: new Date(Date.now() - daysAgo * 24 * 3600e3), ...o });
    await addHold(t.id, newHold(CHECK_HOLD, { snapshot, pro }, Date.now() - daysAgo * 24 * 3600e3));
    return t;
  }
  const riseMails = (to: string | null) => mocks.marketing.filter((m) => m.to === to && m.subject.includes("price went up"));

  it("goes once, ever: a 48-hour hold at the prices from just before the rise, stored before it's sent", async () => {
    const start = await liveSlots();
    const t = await lead(start.pro.priceCents, start.snapshot.priceCents);
    const { before, after } = await proRisesNow();
    const now = Date.now();
    await runNurture(now);
    const mine = riseMails(t.email);
    expect(mine).toHaveLength(1);
    expect(mine[0].subject).toBe(`The Pro Report price went up to $${after.pro.priceCents / 100} (yours is held for 48 hours)`);
    expect(mine[0].text).toContain(`The Pro Report went from $${before.pro.priceCents / 100} to $${after.pro.priceCents / 100} for new orders on `);
    expect(mine[0].text).toContain(`/checkout?tier=pro&domain=${t.domain}&teaser=${t.id}&tt=${t.accessToken}`);
    // The hold is real: stored on the free check under the one price-rise key, and checkout honours it.
    const h = activeHold((await reload(t.id)).config, now + 1000);
    expect(h).toMatchObject({ key: PRICE_RISE_HOLD, cents: { pro: before.pro.priceCents, snapshot: before.snapshot.priceCents } });
    expect(await verifiedHold({ teaserId: t.id, teaserToken: t.accessToken, domain: t.domain })).toEqual(h);
    // Another real rise, then the next hourly run and one after the gap: no second email, no second hold.
    mocks.marketing.length = 0;
    await proRisesNow();
    await runNurture(now + 3600e3);
    await runNurture(now + 30 * 3600e3);
    expect(riseMails(t.email)).toHaveLength(0);
    expect(holdsOf((await reload(t.id)).config).filter((x) => x.key !== CHECK_HOLD)).toHaveLength(1);
  });

  it("never to leads who opted in under the old two-tips-emails wording", async () => {
    const start = await liveSlots();
    const t = await lead(start.pro.priceCents, start.snapshot.priceCents, 3, { consentAt: new Date("2026-12-20T12:00:00Z") });
    await proRisesNow();
    await runNurture(Date.now());
    expect(riseMails(t.email)).toHaveLength(0);
  });

  it("if the send fails, the hold is already there and nothing is sent again", async () => {
    const start = await liveSlots();
    const t = await lead(start.pro.priceCents, start.snapshot.priceCents);
    await proRisesNow();
    vi.mocked(sendMarketing).mockImplementationOnce(async () => false);
    const now = Date.now();
    await runNurture(now);
    expect(holdsOf((await reload(t.id)).config).map((x) => x.key)).toContain(PRICE_RISE_HOLD);
    await runNurture(now + 3600e3);
    expect(riseMails(t.email)).toHaveLength(0);
  });

  it("never within a day of the check, to leads without consent, who bought, or whose check is over 14 days old", async () => {
    const start = await liveSlots();
    const p = start.pro.priceCents;
    const s = start.snapshot.priceCents;
    const ok = await lead(p, s);
    const fresh = await teaser({ consent: true, completedAt: new Date(Date.now() - 3 * 3600e3) });
    const noConsent = await lead(p, s, 3, { consent: false });
    const old = await lead(p, s, 15);
    const bought = await lead(p, s);
    await db.insert(schema.orders).values({ tier: "snapshot", amountCents: 900, status: "paid", livemode: false, paidAt: new Date(), metadata: { email: bought.email } });
    await proRisesNow();
    await runNurture(Date.now());
    expect(riseMails(ok.email)).toHaveLength(1);
    for (const t of [fresh, noConsent, old, bought]) expect(riseMails(t.email)).toHaveLength(0);
  });
});
