/**
 * Report-credit licenses: keys, prices from the live ladder, ladder counting, the purchase (never discounted), issuing
 * and emailing the key once, the show-once reveal, atomic redemption, credit restore on failure, refunds and disputes,
 * and $0 redemption orders staying out of revenue and the ladder. Runs against a real embedded Postgres (PGlite).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-licenses-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  return d;
});
const mocks = vi.hoisted(() => ({
  alerts: [] as string[],
  kickoffs: [] as string[],
  licenseMails: [] as { to: string; subject: string; text: string }[],
  sessions: [] as Record<string, unknown>[],
  stripeOn: { on: false },
  fulfilFail: { on: false },
  mailFail: { on: false },
}));
vi.mock("@/lib/email", () => ({
  sendAdminAlert: vi.fn(async (subject: string) => void mocks.alerts.push(subject)),
  sendAgencyWelcome: vi.fn(async () => {}),
  sendGenerating: vi.fn(async () => {}),
  sendMarketing: vi.fn(async () => true),
  sendLicenseKey: vi.fn(async (to: string, m: { subject: string; text: string }) => {
    if (mocks.mailFail.on) return false;
    mocks.licenseMails.push({ to, ...m });
    return true;
  }),
}));
vi.mock("@/lib/reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/reports")>()),
  kickoff: vi.fn(async (id: string) => void mocks.kickoffs.push(id)),
  track: vi.fn(async () => {}),
}));
vi.mock("@/lib/stripe", async (orig) => ({
  ...(await orig<typeof import("@/lib/stripe")>()),
  stripe: () => (mocks.stripeOn.on ? ({ checkout: { sessions: { expire: async () => ({}) } } } as unknown as Stripe) : null),
  createCheckout: vi.fn(async (_s: unknown, params: Record<string, unknown>) => {
    mocks.sessions.push(params);
    return { id: `cs_test_${mocks.sessions.length}_${Date.now()}`, url: "https://checkout.stripe.test/x" };
  }),
}));
vi.mock("@/lib/fulfill", async (orig) => {
  const real = await orig<typeof import("@/lib/fulfill")>();
  return {
    ...real,
    fulfilWithoutStripe: vi.fn(async (id: string, email: string) => {
      if (mocks.fulfilFail.on) throw new Error("simulated failure");
      return real.fulfilWithoutStripe(id, email);
    }),
  };
});
vi.mock("@/lib/contextdev", () => ({ brandByDomain: vi.fn(async () => null), brandLogo: () => undefined, brandPrimaryColor: () => undefined }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));

import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { getDb, schema } from "@/lib/db";
import { LICENSES, ladderUnits, perReportCents } from "@/lib/pipeline/presets";
import { LICENSE_MIN_REPORT_CENTS, licensePriceCents, licenseQuote } from "@/lib/license-pricing";
import {
  KEY_ALPHABET,
  claimCreditFor,
  creditDrift,
  generateLicenseKey,
  licenseAdminRows,
  licenseByKey,
  reissueLicenseKey,
  resendLicenseKey,
  restoreCredit,
  hashLicenseKey,
  issueLicense,
  keyLast4,
  licenseEmail,
  licenseView,
  normalizeLicenseKey,
  openKey,
  refundRemovalTarget,
  sealKey,
} from "@/lib/licenses";
import { liveSlots, mergeSimultaneousRises, perReport, reportsSold } from "@/lib/slots";
import { replayHistory, replayRises, slotPrices } from "@/lib/ladder";
import { onCheckoutCompleted, onDispute, onRefund } from "@/lib/fulfill";
import { profitSummary } from "@/lib/export";
import { licenseCheckout, runWithLicense } from "@/app/api/checkout/license";
import { POST as checkoutPOST } from "@/app/api/checkout/route";
import { POST as revealPOST } from "@/app/api/license/reveal/route";

type Db = Awaited<ReturnType<typeof getDb>>;
const KEY_IN_TEXT = /WTL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/;
let db: Db;
let n = 0;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;
const ip = () => `10.${n++ % 250}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const fakeStripe = { paymentIntents: { retrieve: async () => ({ latest_charge: null }) }, checkout: { sessions: { list: async () => ({ data: [] }) } } } as unknown as Stripe;

function session(orderId: string, amount: number, o: Partial<Stripe.Checkout.Session> = {}): Stripe.Checkout.Session {
  return {
    id: `cs_${uid()}`,
    metadata: { orderId },
    payment_status: "paid",
    amount_total: amount,
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
    currency: "usd",
    livemode: true,
    payment_intent: `pi_${uid()}`,
    customer_details: { email: "buyer@example.com" },
    customer: null,
    ...o,
  } as unknown as Stripe.Checkout.Session;
}

/** A paid license order and its license with a known key (remaining set as asked). */
async function licenseWith(remaining: number, tier: "lic_pro5" | "lic_snap10" = "lic_pro5") {
  const [o] = await db.insert(schema.orders).values({ tier, amountCents: 19600, status: "paid", livemode: true, paidAt: new Date(), metadata: { email: "owner@example.com" } }).returning();
  const key = generateLicenseKey();
  const res = await issueLicense(o, "owner@example.com", key);
  await db.update(schema.licenses).set({ remaining }).where(eq(schema.licenses.id, res!.license.id));
  return { key, id: res!.license.id, orderId: o.id };
}
const license = async (id: string) => (await db.select().from(schema.licenses).where(eq(schema.licenses.id, id)))[0];

/** A checkout draft with questions and competitors, as /api/draft leaves it. */
async function draft(prompts = 50) {
  const [r] = await db.insert(schema.reports).values({ kind: "pro", domain: `site-${uid()}.com`, status: "draft", accessToken: `tok-${uid()}-long` }).returning();
  return { r, prompts: Array.from({ length: prompts }, (_, i) => ({ text: `Best tool for thing number ${i}?`, intent: "recommendation" })) };
}
const comps = [{ key: "rival", name: "Rival", domain: "rival.com" }];

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-licenses-")) fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.alerts.length = 0;
  mocks.kickoffs.length = 0;
  mocks.licenseMails.length = 0;
  mocks.sessions.length = 0;
  mocks.stripeOn.on = false;
  mocks.fulfilFail.on = false;
  mocks.mailFail.on = false;
});

/* ------------------------------------------------- pure ------------------------------------------------- */

describe("license keys", () => {
  it("are WTL-XXXX-XXXX-XXXX-XXXX (16 characters, ~79 bits) from the unambiguous alphabet, and unique", () => {
    const keys = new Set(Array.from({ length: 2000 }, generateLicenseKey));
    expect(keys.size).toBe(2000);
    for (const k of [...keys].slice(0, 200)) {
      expect(k).toMatch(/^WTL-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
      for (const c of k.slice(4).replace(/-/g, "")) expect(KEY_ALPHABET).toContain(c);
      expect(k.slice(4)).not.toMatch(/[01OIL]/);
    }
    expect(KEY_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it("normalise what people paste, and refuse what can't be a key", () => {
    const k = generateLicenseKey();
    expect(normalizeLicenseKey(k)).toBe(k);
    expect(normalizeLicenseKey(` ${k.toLowerCase()} `)).toBe(k);
    expect(normalizeLicenseKey(k.replace(/-/g, ""))).toBe(k);
    expect(normalizeLicenseKey(k.slice(4))).toBe(k); // without the WTL prefix
    expect(normalizeLicenseKey("WTL-0000-1111-OOOO-2222")).toBeNull(); // look-alike characters keys never contain
    expect(normalizeLicenseKey("WTL-ABCD-EFGH-JKMN")).toBeNull(); // the old, shorter format
    expect(normalizeLicenseKey("WTL-ABCD-EFGH")).toBeNull();
    // Brute-forcing a leaked fingerprint: 31^16 keys.
    expect(Math.log2(KEY_ALPHABET.length ** 16)).toBeGreaterThan(78);
    expect(normalizeLicenseKey(42)).toBeNull();
  });

  it("are stored as a SHA-256 fingerprint and last 4 only; the reveal copy is sealed", () => {
    const k = generateLicenseKey();
    expect(hashLicenseKey(k)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashLicenseKey(k)).toBe(hashLicenseKey(k));
    expect(hashLicenseKey(k)).not.toContain(k);
    expect(keyLast4(k)).toBe(k.slice(-4));
    const sealed = sealKey(k)!;
    expect(sealed).not.toContain(k.slice(4));
    expect(openKey(sealed)).toBe(k);
    const [iv, tag, enc] = sealed.split(".");
    const flipped = `${enc[0] === "A" ? "B" : "A"}${enc.slice(1)}`;
    expect(openKey([iv, tag, flipped].join("."))).toBeNull();
    expect(openKey("garbage")).toBeNull();
  });
});

describe("license prices follow the live ladder", () => {
  it("are a multiple of today's price: 5 Pro for 4, 20 Pro for 15, 10 Snapshots for 8", () => {
    for (const sold of [{ snapshot: 0, pro: 0, dfy: 0 }, { snapshot: 7, pro: 23, dfy: 2 }, { snapshot: 40, pro: 140, dfy: 9 }]) {
      const s = slotPrices(sold);
      const p = { snapshot: s.snapshot.priceCents, pro: s.pro.priceCents };
      expect(licenseQuote("lic_pro5", p).priceCents).toBe(4 * p.pro);
      expect(licenseQuote("lic_pro20", p).priceCents).toBe(15 * p.pro);
      expect(licenseQuote("lic_snap10", p).priceCents).toBe(Math.max(8 * p.snapshot, 10 * LICENSE_MIN_REPORT_CENTS.snapshot));
    }
    expect(licenseQuote("lic_pro5", { snapshot: 900, pro: 4900 })).toMatchObject({ priceCents: 19600, perReportCents: 3920, savingCents: 4900 });
    expect(perReportCents("lic_pro20", 73500)).toBe(3675);
  });

  it("never go below the margin floor times the number of reports", () => {
    expect(licensePriceCents("lic_snap10", 500)).toBe(10 * LICENSE_MIN_REPORT_CENTS.snapshot);
    expect(licensePriceCents("lic_pro20", 1000, { snapshot: 700, pro: 3000 })).toBe(20 * 3000);
    for (const id of ["lic_pro5", "lic_pro20", "lic_snap10"] as const) {
      for (const cents of [100, 900, 4900, 50000]) {
        expect(perReportCents(id, licensePriceCents(id, cents))).toBeGreaterThanOrEqual(LICENSE_MIN_REPORT_CENTS[LICENSES[id].tier]);
      }
    }
  });
});

describe("the ladder counts reports sold", () => {
  it("a license moves its tier by its number of reports; redemptions, re-runs and packs move nothing", () => {
    expect(ladderUnits("lic_pro5")).toEqual({ tier: "pro", n: 5 });
    expect(ladderUnits("lic_pro20")).toEqual({ tier: "pro", n: 20 });
    expect(ladderUnits("lic_snap10")).toEqual({ tier: "snapshot", n: 10 });
    expect(ladderUnits("upgrade")).toEqual({ tier: "pro", n: 1 });
    for (const t of ["license_run", "rerun", "agency10"]) expect(ladderUnits(t)).toBeNull();
    expect(reportsSold([{ tier: "pro", n: 3 }, { tier: "lic_pro5", n: 1 }, { tier: "upgrade", n: 1 }, { tier: "lic_snap10", n: 2 }, { tier: "license_run", n: 9 }])).toEqual({ snapshot: 20, pro: 9, dfy: 0 });
    // The replay sees a 20-report license as 20 Pro sales: two full steps.
    const h = replayHistory(perReport([{ tier: "lic_pro20" }, { tier: "pro" }]));
    expect(h.pro.map((s) => s.lo)).toEqual([4900, 7900, 10900]);
  });

  it("paid live license orders move liveSlots by their reports", async () => {
    const before = await liveSlots();
    await db.insert(schema.orders).values({ tier: "lic_pro5", amountCents: 4 * before.pro.priceCents, status: "paid", livemode: true, paidAt: new Date() });
    const after = await liveSlots();
    expect(after.pro.sold).toBe(before.pro.sold + 5);
    // Test-mode and $0 orders never count.
    await db.insert(schema.orders).values({ tier: "lic_pro20", amountCents: 98000, status: "paid", livemode: false, paidAt: new Date() });
    expect((await liveSlots()).pro.sold).toBe(after.pro.sold);
  });
});

/* ------------------------------------------- purchase -------------------------------------------- */

describe("buying a license", () => {
  it("is priced from the live ladder with no promotion codes (also on the recovery link), named for Stripe", async () => {
    mocks.stripeOn.on = true;
    const slots = await liveSlots();
    const res = await licenseCheckout({ tier: "lic_pro5", email: "buyer@example.com" });
    expect(res.status).toBe(200);
    const params = mocks.sessions[0] as {
      allow_promotion_codes: boolean;
      after_expiration: { recovery: { allow_promotion_codes: boolean } };
      line_items: { price_data: { unit_amount: number; product_data: { name: string; tax_code: string } } }[];
      metadata: { orderId: string; tier: string };
      success_url: string;
    };
    expect(params.allow_promotion_codes).toBe(false);
    expect(params.after_expiration.recovery.allow_promotion_codes).toBe(false);
    expect(params.line_items).toHaveLength(1);
    expect(params.line_items[0].price_data.unit_amount).toBe(4 * slots.pro.priceCents);
    expect(params.line_items[0].price_data.product_data.name).toBe("WhyThem Pro license · 5 reports");
    expect(params.line_items[0].price_data.product_data.tax_code).toBeTruthy();
    expect(params.metadata.tier).toBe("lic_pro5");
    expect(params.success_url).toMatch(/\/license\/new\?o=[0-9a-f-]{36}&rt=/);
    expect(params.success_url).not.toMatch(/WTL-/);
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, params.metadata.orderId));
    expect(o.amountCents).toBe(4 * slots.pro.priceCents);
    expect(o.metadata).not.toHaveProperty("friendDiscountCents");
    expect(o.metadata).not.toHaveProperty("heldPrice");
    expect(o.metadata).toMatchObject({ consent: false });
  });

  it("ignores a friend invite cookie and a price hold sent to /api/checkout", async () => {
    mocks.stripeOn.on = true;
    const slots = await liveSlots();
    const req = new NextRequest("http://localhost/api/checkout", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: "wt_friend=abcdefgh; wt_ref=someagency", "x-forwarded-for": ip() },
      body: JSON.stringify({ tier: "lic_snap10", email: "friend@example.com", teaserId: "00000000-0000-0000-0000-000000000000", teaserToken: "x".repeat(20), friendCents: 500 }),
    });
    const res = await checkoutPOST(req);
    expect(res.status).toBe(200);
    const params = mocks.sessions[0] as { allow_promotion_codes: boolean; line_items: { price_data: { unit_amount: number } }[]; metadata: { orderId: string } };
    expect(params.allow_promotion_codes).toBe(false);
    expect(params.line_items[0].price_data.unit_amount).toBe(licensePriceCents("lic_snap10", slots.snapshot.priceCents));
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, params.metadata.orderId));
    expect(o.metadata).not.toHaveProperty("friendRef");
    expect(o.metadata).not.toHaveProperty("friendDiscountCents");
    expect(o.metadata).not.toHaveProperty("heldPrice");
  });

  it("the webhook issues one license per order, emails the key once, and the success page reveals it once", async () => {
    mocks.stripeOn.on = true;
    await licenseCheckout({ tier: "lic_pro5", email: "buyer@example.com" });
    const url = new URL(String((mocks.sessions[0] as { success_url: string }).success_url));
    const o = url.searchParams.get("o")!;
    const rt = url.searchParams.get("rt")!;
    const reveal = async (token = rt) =>
      (await revealPOST(new NextRequest("http://localhost/api/license/reveal", { method: "POST", headers: { "x-forwarded-for": ip() }, body: JSON.stringify({ o, rt: token }) }))).json();

    expect(await reveal()).toMatchObject({ pending: true });
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, o));
    const s = session(o, order.amountCents);
    await onCheckoutCompleted(fakeStripe, s);
    await onCheckoutCompleted(fakeStripe, s); // repeated delivery
    const lics = await db.select().from(schema.licenses).where(eq(schema.licenses.orderId, o));
    expect(lics).toHaveLength(1);
    expect(lics[0]).toMatchObject({ tier: "pro", total: 5, remaining: 5, status: "active", email: "buyer@example.com" });
    expect(mocks.licenseMails).toHaveLength(1);
    const key = mocks.licenseMails[0].text.match(KEY_IN_TEXT)![0];
    expect(hashLicenseKey(key)).toBe(lics[0].keyHash);
    expect(mocks.licenseMails[0].text).toContain("/license");
    expect(mocks.licenseMails[0].text).not.toContain("Unsubscribe"); // transactional

    expect(await reveal("wrong-token-wrong-token")).toMatchObject({ error: expect.any(String) });
    expect(await reveal()).toMatchObject({ key, tier: "pro", total: 5, remaining: 5 });
    const again = await reveal();
    expect(again).toMatchObject({ shown: true, last4: key.slice(-4), emailed: true });
    expect(again.key).toBeUndefined();
    // Shown and emailed: no copy of the key is kept any more.
    const [after] = await db.select().from(schema.orders).where(eq(schema.orders.id, o));
    expect((after.metadata as { licenseSealed?: string }).licenseSealed).toBeUndefined();
    // The ladder took 5 Pro slots for this one purchase.
    const [paid] = await db.select().from(schema.orders).where(eq(schema.orders.id, o));
    expect(paid.livemode).toBe(true);
  });

  it("without Stripe (local dev) the license is issued at once and never counts", async () => {
    const before = await liveSlots();
    const res = await licenseCheckout({ tier: "lic_snap10", email: "dev@example.com" });
    const { url } = await res.json();
    const o = new URL(url).searchParams.get("o")!;
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, o));
    expect(order.status).toBe("dev_unpaid");
    expect((await db.select().from(schema.licenses).where(eq(schema.licenses.orderId, o)))[0]).toMatchObject({ tier: "snapshot", total: 10, remaining: 10 });
    expect((await liveSlots()).snapshot.sold).toBe(before.snapshot.sold);
  });
});

/* ------------------------------------------- redemption -------------------------------------------- */

describe("running a report with a license", () => {
  it("spends exactly one credit under 6 parallel redemptions with 1 credit left (exactly one report)", async () => {
    const lic = await licenseWith(1);
    const drafts = await Promise.all(Array.from({ length: 6 }, () => draft()));
    const results = await Promise.all(drafts.map((d) => runWithLicense(d.r, { key: lic.key, email: "runner@example.com", prompts: d.prompts, competitors: comps }, ip())));
    const ok = results.filter((r) => r.status === 200);
    expect(ok).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(5);
    expect((await license(lic.id)).remaining).toBe(0);
    expect(await db.select().from(schema.licenseRedemptions).where(eq(schema.licenseRedemptions.licenseId, lic.id))).toHaveLength(1);
    expect(mocks.kickoffs).toHaveLength(1);
    const runs = await db.select().from(schema.orders).where(eq(schema.orders.tier, "license_run"));
    expect(runs.filter((o) => (o.metadata as { licenseId?: string }).licenseId === lic.id)).toHaveLength(1);
  });

  it("the same report clicked twice spends one credit and both go to the report", async () => {
    const lic = await licenseWith(3);
    const d = await draft();
    const [a, b] = await Promise.all([1, 2].map(() => runWithLicense(d.r, { key: lic.key, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip())));
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await license(lic.id)).remaining).toBe(2);
    expect(mocks.kickoffs).toEqual([d.r.id]);
  });

  it("a Pro license runs a Pro Report; a Snapshot license runs a Snapshot with 30 questions; report goes to the entered email", async () => {
    const pro = await licenseWith(5);
    const d1 = await draft(50);
    expect((await runWithLicense(d1.r, { key: pro.key.toLowerCase(), email: "client@agency.com", prompts: d1.prompts, competitors: comps }, ip())).status).toBe(200);
    const [r1] = await db.select().from(schema.reports).where(eq(schema.reports.id, d1.r.id));
    expect(r1).toMatchObject({ kind: "pro", status: "queued", email: "client@agency.com" });

    const snap = await licenseWith(10, "lic_snap10");
    const d2 = await draft(50);
    expect((await runWithLicense(d2.r, { key: snap.key, email: "me@example.com", prompts: d2.prompts, competitors: comps }, ip())).status).toBe(200);
    const [r2] = await db.select().from(schema.reports).where(eq(schema.reports.id, d2.r.id));
    expect(r2.kind).toBe("snapshot");
    expect(await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, d2.r.id))).toHaveLength(30);
    expect((await licenseView(snap.key))?.redemptions).toEqual([{ domain: d2.r.domain, date: expect.any(String) }]);
  });

  it("gives the credit back when the report can't be started", async () => {
    const lic = await licenseWith(2);
    const d = await draft();
    mocks.fulfilFail.on = true;
    const res = await runWithLicense(d.r, { key: lic.key, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip());
    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe("license_failed");
    expect((await license(lic.id)).remaining).toBe(2);
    expect(await db.select().from(schema.licenseRedemptions).where(eq(schema.licenseRedemptions.reportId, d.r.id))).toHaveLength(0);
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.reportId, d.r.id));
    expect(o.status).toBe("license_failed");
    // And it works on the next try.
    mocks.fulfilFail.on = false;
    expect((await runWithLicense(d.r, { key: lic.key, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip())).status).toBe(200);
    expect((await license(lic.id)).remaining).toBe(1);
  });

  it("refuses unknown, void and used-up keys without touching anything", async () => {
    const d = await draft();
    const run = (key: string) => runWithLicense(d.r, { key, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip());
    expect((await (await run("nonsense")).json()).code).toBe("license_invalid");
    expect((await (await run(generateLicenseKey())).json()).code).toBe("license_unknown");
    const used = await licenseWith(0);
    expect((await (await run(used.key)).json()).code).toBe("license_used");
    const v = await licenseWith(3);
    await db.update(schema.licenses).set({ status: "void" }).where(eq(schema.licenses.id, v.id));
    expect((await (await run(v.key)).json()).code).toBe("license_void");
    expect(mocks.kickoffs).toHaveLength(0);
  });

  it("$0 redemption orders are test-mode: never revenue, never a ladder sale", async () => {
    const before = await liveSlots();
    const lic = await licenseWith(5);
    const d = await draft();
    await runWithLicense(d.r, { key: lic.key, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip());
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.reportId, d.r.id));
    expect(o).toMatchObject({ tier: "license_run", amountCents: 0, status: "paid", livemode: false });
    expect(profitSummary([o], []).gross).toBe(0);
    const after = await liveSlots();
    // licenseWith inserted a live 5-report Pro license order; the redemption itself added nothing.
    expect(after.pro.sold).toBe(before.pro.sold + 5);
    expect(after.snapshot.sold).toBe(before.snapshot.sold);
  });
});

/* -------------------------------------------- refunds ---------------------------------------------- */

describe("refunds and disputes on a license", () => {
  async function paidLicense() {
    const [o] = await db.insert(schema.orders).values({ tier: "lic_pro5", amountCents: 19600, metadata: { email: "b@example.com" } }).returning();
    const s = session(o.id, 19600);
    await onCheckoutCompleted(fakeStripe, s);
    const [l] = await db.select().from(schema.licenses).where(eq(schema.licenses.orderId, o.id));
    return { order: o, pi: s.payment_intent as string, lic: l };
  }
  const charge = (pi: string, refunded: number) => ({ payment_intent: pi, amount_refunded: refunded, amount: 19600 }) as unknown as Stripe.Charge;

  it("removal is proportional, rounded down", () => {
    expect(refundRemovalTarget(5, 19600, 7840)).toBe(2);
    expect(refundRemovalTarget(5, 19600, 7800)).toBe(1);
    expect(refundRemovalTarget(5, 19600, 0)).toBe(0);
    expect(refundRemovalTarget(5, 19600, 19600)).toBe(5);
  });

  it("a partial refund takes back that share of unused reports, once; a full refund voids the license", async () => {
    const { pi, lic } = await paidLicense();
    await onRefund(fakeStripe, charge(pi, 7840));
    await onRefund(fakeStripe, charge(pi, 7840)); // repeated event
    let l = await license(lic.id);
    expect(l).toMatchObject({ status: "active", remaining: 3, removed: 2 });
    expect(l.note).toMatch(/2 unused reports/);
    await onRefund(fakeStripe, charge(pi, 19600));
    l = await license(lic.id);
    expect(l).toMatchObject({ status: "void", remaining: 0 });
  });

  it("reports already run stay; a dispute voids the license and alerts", async () => {
    const { pi, lic } = await paidLicense();
    const key = mocks.licenseMails.at(-1)!.text.match(KEY_IN_TEXT)![0];
    const d = await draft();
    await runWithLicense(d.r, { key, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip());
    await onDispute(fakeStripe, { id: `dp_${uid()}`, status: "needs_response", amount: 19600, payment_intent: pi, balance_transactions: [{ fee: 1500 }] } as unknown as Stripe.Dispute);
    expect(await license(lic.id)).toMatchObject({ status: "void", remaining: 0 });
    const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, d.r.id));
    expect(r.status).toBe("queued");
    expect(mocks.alerts.some((a) => a.startsWith("Dispute needs_response"))).toBe(true);
  });
});

describe("license email", () => {
  it("carries the key, how to use it, the /license link and the refund rule", () => {
    const m = licenseEmail({ key: "WTL-ABCD-EFGH-JKMN-PQRS", id: "lic_pro20", priceCents: 73500 });
    expect(m.text).toContain("WTL-ABCD-EFGH-JKMN-PQRS");
    expect(m.text).toMatch(/replacement key/);
    expect(m.text).toContain("$36.75 each");
    expect(m.text).toContain("/license");
    expect(m.text).toMatch(/never expires/);
    expect(m.text).toMatch(/refundable within 14 days/);
  });
});

/* --------------------------------------- review fixes (sprint 6) --------------------------------------- */

describe("license prices never pull lib/margin into presets (no import cycle)", () => {
  it("presets imports neither margin nor license-pricing; presets then license-pricing (then margin, once merged) load in that order", async () => {
    const src = fs.readFileSync(path.resolve("lib/pipeline/presets.ts"), "utf8");
    expect(src).not.toMatch(/from\s+["']@\/lib\/(margin|license-pricing)["']/);
    expect(src).not.toMatch(/import\(["']@\/lib\/(margin|license-pricing)["']\)/);
    vi.resetModules();
    const presets = await import("@/lib/pipeline/presets");
    expect(presets.PRESETS.pro.promptCount).toBeGreaterThan(0);
    const pricing = await import("@/lib/license-pricing");
    expect(pricing.licensePriceCents("lic_pro5", 4900)).toBe(19600);
    // After the merge with the margin stream: margin reads PRESETS at its top level, so it must load cleanly after presets.
    const margin = path.resolve("lib/margin.ts");
    if (fs.existsSync(margin)) {
      const m = (await import(/* @vite-ignore */ margin)) as { MIN_REPORT_CENTS?: Record<string, number> };
      expect(m.MIN_REPORT_CENTS?.pro).toBeGreaterThan(0);
    }
  });
});

describe("licenses earn no agency referral commission", () => {
  it("a license bought through a referral link books no commission, even from a straw buyer", async () => {
    const code = `r${uid()}`.slice(0, 10).toLowerCase().replace(/[^a-z0-9]/g, "a");
    await db.insert(schema.agencies).values({ agencyName: "Ref Agency", domain: `ref-${uid()}.com`, contactEmail: `owner-${uid()}@ref.example`, refCode: code });
    // Even an order that somehow carries a ref (e.g. created before this fix) earns nothing.
    const [o] = await db.insert(schema.orders).values({ tier: "lic_snap10", amountCents: 7200, metadata: { email: "colleague@gmail.com", ref: code } }).returning();
    await onCheckoutCompleted(fakeStripe, session(o.id, 7200, { customer_details: { email: "colleague@gmail.com" } as Stripe.Checkout.Session.CustomerDetails }));
    const ledger = await db.select().from(schema.costLedger).where(eq(schema.costLedger.orderId, o.id));
    expect(ledger.filter((x) => x.operation === "referral_commission")).toHaveLength(0);
    // And new license checkouts never record the cookie's ref at all.
    const res = await checkoutPOST(
      new NextRequest("http://localhost/api/checkout", { method: "POST", headers: { cookie: `wt_ref=${code}`, "x-forwarded-for": ip() }, body: JSON.stringify({ tier: "lic_pro5", email: "x@example.com" }) }),
    );
    const oid = new URL((await res.json()).url).searchParams.get("o")!;
    const [made] = await db.select().from(schema.orders).where(eq(schema.orders.id, oid));
    expect((made.metadata as { ref?: string }).ref).toBeUndefined();
  });
});

describe("price rises: one order is one rise", () => {
  it("a 20-report license that fills two Pro steps reads as one rise, from the price before it to the price after", () => {
    const t = 1_000_000;
    const orders = Array.from({ length: 20 }, () => ({ tier: "pro", at: t }));
    const raw = replayRises(orders).filter((e) => e.tier === "pro");
    expect(raw.length).toBe(2);
    const merged = mergeSimultaneousRises(replayRises(orders));
    const pro = merged.filter((e) => e.tier === "pro");
    expect(pro).toHaveLength(1);
    expect(pro[0]).toMatchObject({ fromCents: raw[0].fromCents, toCents: raw[1].toCents, reason: "step", before: raw[0].before });
    // Rises at different moments stay separate.
    const apart = mergeSimultaneousRises(replayRises(Array.from({ length: 20 }, (_, i) => ({ tier: "pro", at: t + i }))));
    expect(apart.filter((e) => e.tier === "pro")).toHaveLength(2);
  });
});

describe("partial refunds only take back what is unused", () => {
  it("4 of 5 used, 40% refunded: 1 taken back, the note says 1, the owner is alerted; restoreCredit never goes negative", async () => {
    const [o] = await db.insert(schema.orders).values({ tier: "lic_pro5", amountCents: 19600, metadata: { email: "b@example.com" } }).returning();
    const s = session(o.id, 19600);
    await onCheckoutCompleted(fakeStripe, s);
    const [l] = await db.select().from(schema.licenses).where(eq(schema.licenses.orderId, o.id));
    // 4 reports run.
    for (let i = 0; i < 4; i++) await db.insert(schema.licenseRedemptions).values({ licenseId: l.id, reportId: crypto.randomUUID(), email: "b@example.com" });
    await db.update(schema.licenses).set({ remaining: 1 }).where(eq(schema.licenses.id, l.id));
    mocks.alerts.length = 0;
    await onRefund(fakeStripe, { payment_intent: s.payment_intent, amount_refunded: 7840, amount: 19600 } as unknown as Stripe.Charge);
    const after = await license(l.id);
    expect(after).toMatchObject({ remaining: 0, removed: 2, status: "active" });
    expect(after.note).toBe("Partly refunded: 1 unused report taken back.");
    expect(mocks.alerts.some((a) => /covers 2 reports but only 1 was unused/.test(a))).toBe(true);
    await restoreCredit(l.id);
    expect((await license(l.id)).remaining).toBe(0);
    expect(creditDrift(after, 4)).toBe(0);
  });
});

describe("the key can't be lost", () => {
  async function bought() {
    mocks.stripeOn.on = true;
    await licenseCheckout({ tier: "lic_pro5", email: "lost@example.com" });
    const url = new URL(String((mocks.sessions.at(-1) as { success_url: string }).success_url));
    const o = url.searchParams.get("o")!;
    const rt = url.searchParams.get("rt")!;
    const reveal = async () =>
      (await revealPOST(new NextRequest("http://localhost/api/license/reveal", { method: "POST", headers: { "x-forwarded-for": ip() }, body: JSON.stringify({ o, rt }) }))).json();
    return { o, reveal };
  }
  const sealedOf = async (o: string) => ((await db.select().from(schema.orders).where(eq(schema.orders.id, o)))[0].metadata as { licenseSealed?: string }).licenseSealed;

  it("a failed key email alerts the owner and keeps the sealed key past the reveal, so support can resend it", async () => {
    const { o, reveal } = await bought();
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, o));
    mocks.mailFail.on = true;
    await onCheckoutCompleted(fakeStripe, session(o, order.amountCents, { customer_details: { email: "typo@exampel.com" } as Stripe.Checkout.Session.CustomerDetails }));
    expect(mocks.alerts.some((a) => a.startsWith("License key email failed"))).toBe(true);
    const shown = await reveal();
    expect(shown.key).toMatch(KEY_IN_TEXT);
    expect(shown.emailed).toBe(false);
    expect((await reveal()).key).toBeUndefined(); // still shown only once
    expect(await sealedOf(o)).toBeTruthy(); // kept: never emailed

    mocks.mailFail.on = false;
    const r = await resendLicenseKey(o, "lost@example.com");
    expect(r).toMatchObject({ ok: true, emailed: true, to: "lost@example.com" });
    expect(mocks.licenseMails.at(-1)!.text).toContain(shown.key);
    expect(await sealedOf(o)).toBeUndefined(); // shown and emailed: deleted
    expect(await resendLicenseKey(o)).toMatchObject({ ok: false });
  });

  it("reissuing replaces the key: credits stay, the old key stops working, the new one is emailed and works", async () => {
    const { o, reveal } = await bought();
    const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, o));
    await onCheckoutCompleted(fakeStripe, session(o, order.amountCents));
    const old = (await reveal()).key as string;
    const [l] = await db.select().from(schema.licenses).where(eq(schema.licenses.orderId, o));
    await db.update(schema.licenses).set({ remaining: 3 }).where(eq(schema.licenses.id, l.id));
    const r = await reissueLicenseKey(o, "new-owner@example.com");
    expect(r).toMatchObject({ ok: true, emailed: true, to: "new-owner@example.com" });
    const fresh = mocks.licenseMails.at(-1)!.text.match(KEY_IN_TEXT)![0];
    expect(fresh).not.toBe(old);
    expect(await licenseByKey(old)).toBeNull();
    expect(await licenseByKey(fresh)).toMatchObject({ id: l.id, remaining: 3, total: 5, email: "new-owner@example.com" });
    expect((await license(l.id)).note).toMatch(/Key replaced/);
    expect((await reveal()).key).toBeUndefined(); // the success page never shows the new key
    const d = await draft();
    expect((await runWithLicense(d.r, { key: fresh, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip())).status).toBe(200);
  });
});

describe("a credit is never spent without its redemption, and a report is never reset once started", () => {
  it("claim and redemption are one statement; a second claim for the same report spends nothing", async () => {
    const lic = await licenseWith(3);
    const d = await draft();
    const a = await claimCreditFor(lic.key, d.r.id, "a@example.com");
    expect(a).toMatchObject({ id: lic.id, remaining: 2 });
    expect(await claimCreditFor(lic.key, d.r.id, "b@example.com")).toBe("already");
    expect((await license(lic.id)).remaining).toBe(2);
    expect(await db.select().from(schema.licenseRedemptions).where(eq(schema.licenseRedemptions.reportId, d.r.id))).toHaveLength(1);
  });

  it("a request that died after claiming (timeout) is taken over by the next try, without a second credit", async () => {
    const lic = await licenseWith(3);
    const d = await draft();
    await claimCreditFor(lic.key, d.r.id, "a@example.com"); // ...and then the function was killed
    // Within 2 minutes another try is treated as in flight: nothing is spent.
    expect((await runWithLicense(d.r, { key: lic.key, email: "a@example.com", prompts: d.prompts, competitors: comps }, ip())).status).toBe(200);
    expect(mocks.kickoffs).toHaveLength(0);
    await db.update(schema.licenseRedemptions).set({ createdAt: new Date(Date.now() - 5 * 60_000) }).where(eq(schema.licenseRedemptions.reportId, d.r.id));
    expect((await runWithLicense(d.r, { key: lic.key, email: "a@example.com", prompts: d.prompts, competitors: comps }, ip())).status).toBe(200);
    expect(mocks.kickoffs).toEqual([d.r.id]);
    expect((await license(lic.id)).remaining).toBe(2);
  });

  it("a report queued meanwhile (another tab) is left alone and the credit is given back", async () => {
    const lic = await licenseWith(2);
    const d = await draft();
    // The route read it as a draft; by the time this request runs, another tab has queued it.
    await db.update(schema.reports).set({ status: "queued" }).where(eq(schema.reports.id, d.r.id));
    const res = await runWithLicense(d.r, { key: lic.key, email: "x@example.com", prompts: d.prompts.slice(0, 3), competitors: comps }, ip());
    expect(res.status).toBe(200);
    const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, d.r.id));
    expect(r.status).toBe("queued");
    expect(await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, d.r.id))).toHaveLength(0);
    expect((await license(lic.id)).remaining).toBe(2);
    expect(await db.select().from(schema.licenseRedemptions).where(eq(schema.licenseRedemptions.reportId, d.r.id))).toHaveLength(0);
  });
});

describe("/license/admin rows", () => {
  it("list license orders only (not $0 redemption orders), with unused credits and delivery state", async () => {
    const lic = await licenseWith(2);
    const d = await draft();
    await runWithLicense(d.r, { key: lic.key, email: "x@example.com", prompts: d.prompts, competitors: comps }, ip());
    const rows = await licenseAdminRows(1000);
    expect(rows.every((r) => r.tier.startsWith("lic_"))).toBe(true);
    const row = rows.find((r) => r.orderId === lic.orderId)!;
    expect(row.license).toMatchObject({ remaining: 1, total: 5 });
    expect(row.used).toBe(1);
    // licenseWith set remaining by hand (2 of 5 with nothing run): the admin page shows it as off.
    expect(row.drift).toBe(1 - (5 - 0 - 1));
  });
});
