/**
 * Pro Report -> Done-for-you upgrade: the price maths and eligibility (pure), and fulfilment against a real embedded
 * Postgres (a paid upgrade starts the done-for-you work, starts no new run and can't be bought twice).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-dfy-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  return d;
});
const mocks = vi.hoisted(() => ({ alerts: [] as string[], kickoffs: [] as string[] }));
vi.mock("@/lib/email", () => ({
  sendAdminAlert: vi.fn(async (subject: string) => void mocks.alerts.push(subject)),
  sendAgencyWelcome: vi.fn(async () => {}),
  sendGenerating: vi.fn(async () => {}),
}));
vi.mock("@/lib/reports", async (orig) => ({
  ...(await orig<typeof import("@/lib/reports")>()),
  kickoff: vi.fn(async (id: string) => void mocks.kickoffs.push(id)),
  track: vi.fn(async () => {}),
}));
vi.mock("@/lib/contextdev", () => ({ brandByDomain: vi.fn(async () => null), brandLogo: () => undefined, brandPrimaryColor: () => undefined }));
vi.mock("@/lib/slots", () => ({ refreshSlots: vi.fn() }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), cacheLife: vi.fn(), cacheTag: vi.fn() }));

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { onCheckoutCompleted, startDevDfyUpgrade } from "@/lib/fulfill";
import { dfyBlockMessage, dfyUpgradeBlock, dfyUpgradeFor, dfyUpgradePriceCents, isDfyUpgrade, paidTowardProCents } from "@/lib/dfy-upgrade";
import { MIN_UPGRADE_CENTS } from "@/lib/upgrade";

describe("upgrade price", () => {
  it("charges the Done-for-you price minus the Pro payment", () => {
    expect(dfyUpgradePriceCents(19900, 4900)).toBe(15000);
    expect(dfyUpgradePriceCents(22900, 7900)).toBe(15000);
  });
  it("never charges less than the minimum", () => {
    expect(dfyUpgradePriceCents(19900, 19900)).toBe(MIN_UPGRADE_CENTS);
    expect(dfyUpgradePriceCents(19900, 50000)).toBe(MIN_UPGRADE_CENTS);
    expect(dfyUpgradePriceCents(19900, -5)).toBe(19900);
  });
  it("counts only what was paid for the report: refunds and the re-run add-on are left out", () => {
    expect(paidTowardProCents({ tier: "pro", amountCents: 4900, refundedCents: 0 })).toBe(4900);
    expect(paidTowardProCents({ tier: "pro", amountCents: 4900, refundedCents: 1000 })).toBe(3900);
    expect(paidTowardProCents({ tier: "pro", amountCents: 4900, refundedCents: 4900 })).toBe(0);
    expect(paidTowardProCents({ tier: "snapshot", amountCents: 900 + 3900, refundedCents: 0, addons: ["rerun"] })).toBe(900);
  });
  it("counts the Snapshot payment a Snapshot -> Pro upgrade credited", () => {
    expect(paidTowardProCents({ tier: "upgrade", amountCents: 4000, refundedCents: 0, metadata: { creditCents: 900 } })).toBe(4900);
    expect(paidTowardProCents({ tier: "upgrade", amountCents: 4000, refundedCents: 0, metadata: { creditCents: "x" } })).toBe(4000);
  });
});

describe("eligibility", () => {
  const pro = { kind: "pro", status: "complete", agencyId: null, whiteLabel: null, orderId: "o1" };
  const paid = { tier: "pro", status: "paid" };
  it("allows a paid, complete, non-agency Pro report with no Done-for-you yet", () => {
    expect(dfyUpgradeBlock(pro, paid, false)).toBeNull();
    expect(dfyUpgradeBlock(pro, { tier: "upgrade", status: "partially_refunded" }, false)).toBeNull();
    expect(dfyUpgradeBlock(pro, { tier: "pro", status: "dev_unpaid" }, false)).toBeNull();
  });
  it("refuses everything else", () => {
    expect(dfyUpgradeBlock(null, null, false)).toBe("not_found");
    expect(dfyUpgradeBlock({ ...pro, kind: "snapshot" }, paid, false)).toBe("not_pro");
    expect(dfyUpgradeBlock({ ...pro, status: "running_engines" }, paid, false)).toBe("not_ready");
    expect(dfyUpgradeBlock({ ...pro, agencyId: "a1" }, paid, false)).toBe("agency");
    expect(dfyUpgradeBlock({ ...pro, whiteLabel: { agencyName: "X" } }, paid, false)).toBe("agency");
    expect(dfyUpgradeBlock({ ...pro, orderId: null }, null, false)).toBe("not_paid");
    expect(dfyUpgradeBlock(pro, { tier: "pro", status: "refunded" }, false)).toBe("not_paid");
    expect(dfyUpgradeBlock(pro, { tier: "pro", status: "pending" }, false)).toBe("not_paid");
    expect(dfyUpgradeBlock(pro, { tier: "dfy", status: "paid" }, false)).toBe("already_dfy");
    expect(dfyUpgradeBlock(pro, paid, true)).toBe("already_dfy");
  });
  it("explains the blocks an owner can act on", () => {
    expect(dfyBlockMessage("already_dfy")).toMatch(/already have a Done-for-you order/);
    expect(dfyBlockMessage("not_ready")).toMatch(/still being built/);
    expect(dfyBlockMessage("not_found")).toBeNull();
  });
});

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
let n = 0;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}tok`;
const fakeStripe = { paymentIntents: { retrieve: async () => ({ latest_charge: { id: "ch_x", balance_transaction: { fee: 450, net: 14550 } } }) } } as unknown as Stripe;

async function proReport(orderStatus = "paid", amountCents = 4900) {
  const token = uid();
  const [r] = await db.insert(schema.reports).values({ kind: "pro", domain: "acme.com", status: "complete", accessToken: token, email: "owner@acme.com" }).returning();
  const [o] = await db.insert(schema.orders).values({ tier: "pro", reportId: r.id, amountCents, status: orderStatus, livemode: true, metadata: { email: "owner@acme.com", domain: "acme.com" } }).returning();
  await db.update(schema.reports).set({ orderId: o.id }).where(eq(schema.reports.id, r.id));
  return { r: { ...r, orderId: o.id }, token, proOrder: o };
}
async function upgradeOrder(reportId: string, proOrderId: string, amountCents: number) {
  const [o] = await db
    .insert(schema.orders)
    .values({ tier: "dfy", reportId, amountCents, metadata: { email: "owner@acme.com", domain: "acme.com", listCents: amountCents, dfyFor: reportId, proOrderId, creditCents: 4900 } })
    .returning();
  return o;
}
const session = (orderId: string, amount: number) =>
  ({
    id: `cs_${uid()}`,
    metadata: { orderId },
    payment_status: "paid",
    amount_total: amount,
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
    currency: "usd",
    livemode: true,
    payment_intent: `pi_${uid()}`,
    customer_details: { email: "owner@acme.com" },
    customer: null,
  }) as unknown as Stripe.Checkout.Session;

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-dfy-")) fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.alerts.length = 0;
  mocks.kickoffs.length = 0;
});

describe("Pro -> Done-for-you upgrade against the database", () => {
  it("finds an eligible report only with the owner token, with the Pro payment to credit", async () => {
    const { r, token, proOrder } = await proReport();
    const up = await dfyUpgradeFor(r.id, token);
    expect(isDfyUpgrade(up)).toBe(true);
    if (isDfyUpgrade(up)) {
      expect(up.paidCents).toBe(4900);
      expect(up.proOrderId).toBe(proOrder.id);
    }
    expect(await dfyUpgradeFor(r.id, "wrong-token-123")).toEqual({ blocked: "not_found" });
    expect(await dfyUpgradeFor(r.id, null)).toEqual({ blocked: "not_found" });
  });

  it("a paid upgrade starts the done-for-you work, queues no new run, keeps the report as it is and can't be sold twice", async () => {
    const { r, token, proOrder } = await proReport();
    const o = await upgradeOrder(r.id, proOrder.id, 15000);
    // Pending (not paid yet): still upgradable, so pressing Pay again works.
    expect(isDfyUpgrade(await dfyUpgradeFor(r.id, token))).toBe(true);

    await onCheckoutCompleted(fakeStripe, session(o.id, 15000));
    const [paid] = await db.select().from(schema.orders).where(eq(schema.orders.id, o.id));
    expect(paid.status).toBe("paid");
    expect(paid.amountCents).toBe(15000);
    expect((paid.metadata as { dfy?: { status: string } }).dfy?.status).toBe("new");
    expect(mocks.kickoffs).toEqual([]);
    expect(mocks.alerts.filter((a) => a.startsWith("New done-for-you order (upgrade from Pro)"))).toHaveLength(1);
    expect(mocks.alerts.some((a) => a.startsWith("Second payment"))).toBe(false);
    const [rep] = await db.select().from(schema.reports).where(eq(schema.reports.id, r.id));
    expect(rep.status).toBe("complete");
    expect(rep.orderId).toBe(proOrder.id);

    // Stripe retries the event: nothing happens twice.
    await onCheckoutCompleted(fakeStripe, session(o.id, 15000));
    expect(mocks.alerts.filter((a) => a.startsWith("New done-for-you order"))).toHaveLength(1);

    expect(await dfyUpgradeFor(r.id, token)).toEqual({ blocked: "already_dfy" });
  });

  it("two upgrade checkouts for one report that were both paid start the work once and flag the second for a refund", async () => {
    const { r, proOrder } = await proReport();
    // Both created while the other was still pending (Back + Pay again, a second tab): checkout let both through.
    const a = await upgradeOrder(r.id, proOrder.id, 15000);
    const b = await upgradeOrder(r.id, proOrder.id, 15000);
    await Promise.all([onCheckoutCompleted(fakeStripe, session(a.id, 15000)), onCheckoutCompleted(fakeStripe, session(b.id, 15000))]);
    const rows = await db.select().from(schema.orders).where(eq(schema.orders.reportId, r.id));
    const started = rows.filter((o) => o.tier === "dfy" && (o.metadata as { dfy?: unknown }).dfy);
    expect(started).toHaveLength(1);
    expect(mocks.alerts.filter((x) => x.startsWith("New done-for-you order"))).toHaveLength(1);
    expect(mocks.alerts.filter((x) => x.startsWith("Second payment for one report"))).toHaveLength(1);
    const [pro] = await db.select().from(schema.orders).where(eq(schema.orders.id, proOrder.id));
    expect((pro.metadata as { dfyOrderId?: string }).dfyOrderId).toBe(started[0].id);
    expect(mocks.kickoffs).toEqual([]);

    // Stripe redelivers the losing payment: still no work started, no second alert.
    const loser = started[0].id === a.id ? b : a;
    await onCheckoutCompleted(fakeStripe, session(loser.id, 15000));
    expect(mocks.alerts.filter((x) => x.startsWith("Second payment for one report"))).toHaveLength(1);
    expect(mocks.alerts.filter((x) => x.startsWith("New done-for-you order"))).toHaveLength(1);
  });

  it("an upgrade whose holder was fully refunded can be bought again", async () => {
    const { r, proOrder } = await proReport();
    const a = await upgradeOrder(r.id, proOrder.id, 15000);
    await onCheckoutCompleted(fakeStripe, session(a.id, 15000));
    await db.update(schema.orders).set({ status: "refunded", refundedCents: 15000 }).where(eq(schema.orders.id, a.id));
    const b = await upgradeOrder(r.id, proOrder.id, 15000);
    await onCheckoutCompleted(fakeStripe, session(b.id, 15000));
    const [paidB] = await db.select().from(schema.orders).where(eq(schema.orders.id, b.id));
    expect((paidB.metadata as { dfy?: unknown }).dfy).toBeTruthy();
    expect(mocks.alerts.filter((x) => x.startsWith("New done-for-you order"))).toHaveLength(2);
    expect(mocks.alerts.some((x) => x.startsWith("Second payment"))).toBe(false);
  });

  it("a re-run of the same Pro payment can't buy Done-for-you a second time", async () => {
    const { r, proOrder } = await proReport();
    const o = await upgradeOrder(r.id, proOrder.id, 15000);
    await onCheckoutCompleted(fakeStripe, session(o.id, 15000));
    const childToken = uid();
    const [child] = await db
      .insert(schema.reports)
      .values({ kind: "pro", domain: "acme.com", status: "complete", accessToken: childToken, orderId: proOrder.id, source: "rerun", parentReportId: r.id })
      .returning();
    expect(await dfyUpgradeFor(child.id, childToken)).toEqual({ blocked: "already_dfy" });
  });

  it("refuses an unpaid or refunded Pro report", async () => {
    const pending = await proReport("pending");
    expect(await dfyUpgradeFor(pending.r.id, pending.token)).toEqual({ blocked: "not_paid" });
    const refunded = await proReport("refunded");
    expect(await dfyUpgradeFor(refunded.r.id, refunded.token)).toEqual({ blocked: "not_paid" });
  });

  it("dev mode (no Stripe) flags the work for a dev_unpaid upgrade only", async () => {
    const { r, proOrder } = await proReport("dev_unpaid");
    const o = await upgradeOrder(r.id, proOrder.id, 15000);
    await startDevDfyUpgrade(o.id, "owner@acme.com"); // still pending: refused
    expect(mocks.alerts).toEqual([]);
    await db.update(schema.orders).set({ status: "dev_unpaid" }).where(eq(schema.orders.id, o.id));
    await startDevDfyUpgrade(o.id, "owner@acme.com");
    expect(mocks.alerts.filter((a) => a.startsWith("New done-for-you order (upgrade from Pro)"))).toHaveLength(1);
    expect(mocks.kickoffs).toEqual([]);
  });
});
