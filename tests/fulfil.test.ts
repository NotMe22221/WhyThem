/**
 * Webhook fulfilment against a real (embedded) Postgres: duplicate and concurrent deliveries, the paid order deciding
 * the tier, promotion codes, agency packs and top-ups, refunds, disputes, and delayed payment methods.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

// A throwaway embedded database (getDb creates and migrates it). Set before any app module reads the env.
const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-fulfil-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  return d;
});

const mocks = vi.hoisted(() => ({
  alerts: [] as string[],
  welcomes: [] as string[],
  kickoffs: [] as string[],
  kickoffFail: { n: 0 },
}));
vi.mock("@/lib/email", () => ({
  sendAdminAlert: vi.fn(async (subject: string) => void mocks.alerts.push(subject)),
  sendAgencyWelcome: vi.fn(async (email: string) => void mocks.welcomes.push(email)),
  sendGenerating: vi.fn(async () => {}),
  sendMarketing: vi.fn(async () => true),
}));
vi.mock("@/lib/reports", () => ({
  kickoff: vi.fn(async (id: string) => {
    if (mocks.kickoffFail.n > 0) {
      mocks.kickoffFail.n--;
      throw new Error("transient");
    }
    mocks.kickoffs.push(id);
  }),
  track: vi.fn(async () => {}),
}));
vi.mock("@/lib/contextdev", () => ({ brandByDomain: vi.fn(async () => null), brandLogo: () => undefined, brandPrimaryColor: () => undefined }));
vi.mock("@/lib/slots", () => ({ refreshSlots: vi.fn() }));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void fn() }));

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { onAsyncPaymentFailed, onCheckoutCompleted, onDispute, onRefund } from "@/lib/fulfill";

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
let n = 0;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

/** A fake Stripe client: fees from a balance transaction, and session lookup by payment intent. */
const sessionsByPi = new Map<string, string>();
const fakeStripe = {
  paymentIntents: { retrieve: async () => ({ latest_charge: { id: "ch_x", balance_transaction: { fee: 172, net: 4728 } } }) },
  checkout: { sessions: { list: async ({ payment_intent }: { payment_intent: string }) => ({ data: sessionsByPi.has(payment_intent) ? [{ metadata: { orderId: sessionsByPi.get(payment_intent) } }] : [] }) } },
} as unknown as Stripe;

function session(orderId: string, o: Partial<Stripe.Checkout.Session> = {}): Stripe.Checkout.Session {
  return {
    id: `cs_${uid()}`,
    metadata: { orderId },
    payment_status: "paid",
    amount_total: 4900,
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
    currency: "usd",
    livemode: true,
    payment_intent: `pi_${uid()}`,
    customer_details: { email: "buyer@example.com" },
    customer: null,
    ...o,
  } as unknown as Stripe.Checkout.Session;
}
const order = async (id: string) => (await db.select().from(schema.orders).where(eq(schema.orders.id, id)))[0];
const agency = async (id: string) => (await db.select().from(schema.agencies).where(eq(schema.agencies.id, id)))[0];

async function draftReport(kind: "snapshot" | "pro" = "pro") {
  const [r] = await db.insert(schema.reports).values({ kind, domain: "acme.com", status: "awaiting_payment", accessToken: uid() }).returning();
  // What the LAST checkout call left on the report (the browser can change this until a session is paid).
  await db.insert(schema.prompts).values(Array.from({ length: 50 }, (_, i) => ({ reportId: r.id, text: `pro question ${i}`, intent: "x", position: i })));
  return r;
}
async function reportOrder(reportId: string, tier: string, amountCents: number, promptCount: number) {
  const [o] = await db
    .insert(schema.orders)
    .values({
      tier,
      reportId,
      amountCents,
      metadata: { email: "buyer@example.com", domain: "acme.com", listCents: amountCents, kind: tier === "snapshot" ? "snapshot" : "pro", prompts: Array.from({ length: promptCount }, (_, i) => ({ text: `paid question ${i}`, intent: "x" })), competitors: [{ key: "rival", name: "Rival", domain: "rival.com" }] },
    })
    .returning();
  return o;
}
async function packOrder(tier: "agency3" | "agency10" | "agency25", meta: Record<string, unknown>) {
  const priceCents = { agency3: 12900, agency10: 39900, agency25: 99900 }[tier];
  const [o] = await db.insert(schema.orders).values({ tier, amountCents: priceCents, metadata: { listCents: priceCents, ...meta } }).returning();
  return o;
}

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-fulfil-")) fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.alerts.length = 0;
  mocks.welcomes.length = 0;
  mocks.kickoffs.length = 0;
  mocks.kickoffFail.n = 0;
});

describe("CODE-2: the paid order decides what is delivered", () => {
  it("delivers a paid $9 Snapshot as a Snapshot even after a later Pro checkout call, and flags a second payment", async () => {
    const r = await draftReport("pro");
    const snap = await reportOrder(r.id, "snapshot", 900, 30);
    const pro = await reportOrder(r.id, "pro", 4900, 50);
    await onCheckoutCompleted(fakeStripe, session(snap.id, { amount_total: 900 }));
    const [rep] = await db.select().from(schema.reports).where(eq(schema.reports.id, r.id));
    expect(rep.kind).toBe("snapshot");
    expect(rep.status).toBe("queued");
    expect(rep.orderId).toBe(snap.id);
    expect(rep.competitors).toEqual([{ key: "rival", name: "Rival", domain: "rival.com" }]);
    const prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, r.id));
    expect(prompts).toHaveLength(30);
    expect(prompts.every((p) => p.text.startsWith("paid question"))).toBe(true);
    expect(mocks.kickoffs).toEqual([r.id]);

    // The other (older) session gets paid too: no second build, no tier change, the owner is told to refund it.
    await onCheckoutCompleted(fakeStripe, session(pro.id));
    const [after] = await db.select().from(schema.reports).where(eq(schema.reports.id, r.id));
    expect(after.kind).toBe("snapshot");
    expect(after.orderId).toBe(snap.id);
    expect(mocks.kickoffs).toEqual([r.id]);
    expect(mocks.alerts.some((a) => a.startsWith("Second payment for one report"))).toBe(true);
    expect((await order(pro.id)).status).toBe("paid"); // real money, counted until refunded
  });

  it("delivers an upgrade or done-for-you order as Pro", async () => {
    const r = await draftReport("snapshot");
    const up = await reportOrder(r.id, "upgrade", 4000, 50);
    await onCheckoutCompleted(fakeStripe, session(up.id, { amount_total: 4000 }));
    const [rep] = await db.select().from(schema.reports).where(eq(schema.reports.id, r.id));
    expect(rep.kind).toBe("pro");
  });
});

describe("CODE-3: idempotent, atomic fulfilment", () => {
  it("fulfils once for duplicate and concurrent deliveries", async () => {
    const r = await draftReport();
    const o = await reportOrder(r.id, "pro", 4900, 50);
    const s = session(o.id);
    await Promise.all([onCheckoutCompleted(fakeStripe, s), onCheckoutCompleted(fakeStripe, s), onCheckoutCompleted(fakeStripe, s)]);
    await onCheckoutCompleted(fakeStripe, s);
    expect(mocks.kickoffs).toEqual([r.id]);
    const paid = await order(o.id);
    expect(paid.status).toBe("paid");
    expect(paid.stripeFeeCents).toBe(172);
    expect((paid.metadata as { fulfilledAt?: string }).fulfilledAt).toBeTruthy();
    expect(mocks.alerts).toEqual([]);
  });

  it("a failure mid-fulfilment is finished by Stripe's retry instead of being skipped", async () => {
    const r = await draftReport();
    const o = await reportOrder(r.id, "snapshot", 900, 30);
    const s = session(o.id, { amount_total: 900 });
    mocks.kickoffFail.n = 1;
    await expect(onCheckoutCompleted(fakeStripe, s)).rejects.toThrow("transient");
    const mid = await order(o.id);
    expect(mid.status).toBe("paid");
    expect((mid.metadata as { fulfilledAt?: string; fulfilLease?: string }).fulfilledAt).toBeUndefined();
    expect((mid.metadata as { fulfilLease?: string }).fulfilLease).toBeUndefined(); // released for the retry
    await onCheckoutCompleted(fakeStripe, s);
    expect((await order(o.id)).metadata).toMatchObject({ fulfilledAt: expect.any(String) });
    // The report was queued by the first attempt (the resume cron builds queued reports), never queued twice.
    const [rep] = await db.select().from(schema.reports).where(eq(schema.reports.id, r.id));
    expect(rep.status).toBe("queued");
    expect(rep.orderId).toBe(o.id);
  });

  it("records what Stripe charged with a promotion code, not the list price", async () => {
    const r = await draftReport();
    const o = await reportOrder(r.id, "pro", 4900, 50);
    await onCheckoutCompleted(fakeStripe, session(o.id, { amount_total: 3920, total_details: { amount_discount: 980, amount_shipping: 0, amount_tax: 0 } }));
    const paid = await order(o.id);
    expect(paid.amountCents).toBe(3920);
    expect(paid.metadata).toMatchObject({ listCents: 4900, discountCents: 980 });
  });
});

describe("CODE-22: delayed payment methods", () => {
  it("doesn't build or count anything until the money arrives, and handles failure", async () => {
    const r = await draftReport();
    const o = await reportOrder(r.id, "pro", 4900, 50);
    const s = session(o.id, { payment_status: "unpaid" });
    await onCheckoutCompleted(fakeStripe, s);
    expect((await order(o.id)).status).toBe("processing");
    expect(mocks.kickoffs).toEqual([]);
    await onAsyncPaymentFailed(s);
    expect((await order(o.id)).status).toBe("payment_failed");
    expect(mocks.alerts.some((a) => a.startsWith("Delayed payment failed"))).toBe(true);
  });
  it("builds the report when the delayed payment succeeds", async () => {
    const r = await draftReport();
    const o = await reportOrder(r.id, "pro", 4900, 50);
    await onCheckoutCompleted(fakeStripe, session(o.id, { payment_status: "unpaid" }));
    await onCheckoutCompleted(fakeStripe, session(o.id, { payment_status: "paid" }));
    expect((await order(o.id)).status).toBe("paid");
    expect(mocks.kickoffs).toEqual([r.id]);
  });
});

describe("agency packs (takeover fix, UX-13 top-ups, CODE-10, CODE-12)", () => {
  it("a stranger typing an existing agency's website gets a separate account; retries never add credits twice", async () => {
    const [owner] = await db.insert(schema.agencies).values({ domain: `own-${uid()}.io`, contactEmail: "boss@own.io", creditsSnapshot: 1, creditsTeaser: 5 }).returning();
    const o = await packOrder("agency10", { email: "stranger@evil.com", agencyDomain: owner.domain });
    const s = session(o.id, { amount_total: 39900, customer_details: { email: "stranger@evil.com" } as Stripe.Checkout.Session.CustomerDetails });
    await Promise.all([onCheckoutCompleted(fakeStripe, s), onCheckoutCompleted(fakeStripe, s)]);
    await onCheckoutCompleted(fakeStripe, s);
    expect((await agency(owner.id)).creditsSnapshot).toBe(1);
    const paid = await order(o.id);
    expect(paid.agencyId).not.toBe(owner.id);
    const created = await agency(paid.agencyId!);
    expect(created.creditsSnapshot).toBe(10);
    expect(created.contactEmail).toBe("stranger@evil.com");
    expect(mocks.welcomes).toEqual(["stranger@evil.com"]);
  });

  it("a dashboard top-up lands on the signed-in agency, once, and earns it no commission on its own code", async () => {
    const [a] = await db.insert(schema.agencies).values({ domain: `top-${uid()}.io`, contactEmail: "me@top.io", refCode: `r${uid()}`.slice(0, 10), creditsSnapshot: 2, creditsTeaser: 4 }).returning();
    const o = await packOrder("agency3", { email: "me@top.io", agencyDomain: a.domain, topUpAgencyId: a.id, ref: a.refCode });
    const s = session(o.id, { amount_total: 12900, customer_details: { email: "colleague@gmail.com" } as Stripe.Checkout.Session.CustomerDetails });
    await onCheckoutCompleted(fakeStripe, s);
    await onCheckoutCompleted(fakeStripe, s);
    const after = await agency(a.id);
    expect(after.creditsSnapshot).toBe(5);
    expect(after.creditsTeaser).toBe(10);
    const ledger = await db.select().from(schema.costLedger).where(eq(schema.costLedger.orderId, o.id));
    expect(ledger).toEqual([]);
  });

  it("refunds take back unused credits pro rata and reverse commissions; repeats and out-of-order events converge", async () => {
    const [referrer] = await db.insert(schema.agencies).values({ domain: `ref-${uid()}.io`, contactEmail: "ref@ref.io", refCode: `q${uid()}`.slice(0, 10) }).returning();
    const o = await packOrder("agency10", { email: "new@client-agency.com", agencyDomain: `client-${uid()}.com`, ref: referrer.refCode });
    const pi = `pi_${uid()}`;
    await onCheckoutCompleted(fakeStripe, session(o.id, { amount_total: 39900, payment_intent: pi, customer_details: { email: "new@client-agency.com" } as Stripe.Checkout.Session.CustomerDetails }));
    const paid = await order(o.id);
    const commission = async () =>
      Math.round((await db.select().from(schema.costLedger).where(eq(schema.costLedger.orderId, o.id))).reduce((s, r) => s + Number(r.costUsd), 0) * 100);
    expect(await commission()).toBe(11970);
    // Spend 3 of the 10 Snapshot credits.
    await db.update(schema.agencies).set({ creditsSnapshot: 7 }).where(eq(schema.agencies.id, paid.agencyId!));

    const charge = (refunded: number) => ({ payment_intent: pi, amount: 39900, amount_refunded: refunded }) as Stripe.Charge;
    await onRefund(fakeStripe, charge(19950)); // half
    await onRefund(fakeStripe, charge(19950)); // duplicate delivery
    expect((await agency(paid.agencyId!)).creditsSnapshot).toBe(2); // 7 − 5
    expect((await order(o.id)).status).toBe("partially_refunded");
    expect(await commission()).toBe(5985);

    await onRefund(fakeStripe, charge(39900)); // the rest
    await onRefund(fakeStripe, charge(19950)); // an older event arriving late changes nothing
    const done = await order(o.id);
    expect(done.status).toBe("refunded");
    expect(done.refundedCents).toBe(39900);
    expect((await agency(paid.agencyId!)).creditsSnapshot).toBe(0); // never negative: used credits can't be taken back
    expect(await commission()).toBe(0);
  });

  it("a refund that arrives before checkout.session.completed is kept and applied; nothing is fulfilled", async () => {
    const o = await packOrder("agency3", { email: "early@x.com", agencyDomain: `early-${uid()}.com` });
    const pi = `pi_${uid()}`;
    sessionsByPi.set(pi, o.id);
    await onRefund(fakeStripe, { payment_intent: pi, amount: 12900, amount_refunded: 12900 } as Stripe.Charge);
    expect((await order(o.id)).status).toBe("pending");
    await onCheckoutCompleted(fakeStripe, session(o.id, { amount_total: 12900, payment_intent: pi }));
    const done = await order(o.id);
    expect(done.status).toBe("refunded");
    expect(done.refundedCents).toBe(12900);
    expect(done.agencyId).toBeNull();
    expect(mocks.welcomes).toEqual([]);
  });

  it("a dispute freezes the pack and the commission; winning restores the order and the commission", async () => {
    const [referrer] = await db.insert(schema.agencies).values({ domain: `ref2-${uid()}.io`, contactEmail: "ref2@ref.io", refCode: `d${uid()}`.slice(0, 10) }).returning();
    const o = await packOrder("agency3", { email: "d@disputer.com", agencyDomain: `disputer-${uid()}.com`, ref: referrer.refCode });
    const pi = `pi_${uid()}`;
    await onCheckoutCompleted(fakeStripe, session(o.id, { amount_total: 12900, payment_intent: pi, customer_details: { email: "d@disputer.com" } as Stripe.Checkout.Session.CustomerDetails }));
    const ag = (await order(o.id)).agencyId!;
    const dispute = (status: string, fees: number[]) =>
      ({ id: "dp_1", payment_intent: pi, amount: 12900, status, balance_transactions: fees.map((fee) => ({ fee })) }) as unknown as Stripe.Dispute;
    await onDispute(fakeStripe, dispute("needs_response", [1500]));
    let d = await order(o.id);
    expect(d.status).toBe("disputed");
    expect(d.metadata).toMatchObject({ dispute: { status: "needs_response", feeCents: 1500, amountCents: 12900 } });
    expect((await agency(ag)).creditsSnapshot).toBe(0);
    const sum = async () => Math.round((await db.select().from(schema.costLedger).where(eq(schema.costLedger.orderId, o.id))).reduce((s, r) => s + Number(r.costUsd), 0) * 100);
    expect(await sum()).toBe(0);

    await onDispute(fakeStripe, dispute("won", [1500, -1500, 0]));
    await onDispute(fakeStripe, dispute("needs_response", [1500])); // late, older event: ignored
    d = await order(o.id);
    expect(d.status).toBe("paid");
    expect(d.metadata).toMatchObject({ dispute: { status: "won" } });
    expect(await sum()).toBe(3870);
    expect(mocks.alerts.some((a) => a.startsWith("Dispute won"))).toBe(true);
  });
  it("refunding or disputing a duplicate payment (recovery-link copy) never touches the order's own payment", async () => {
    const o = await packOrder("agency10", { email: "dup@dup-agency.com", agencyDomain: `dup-${uid()}.com` });
    const piA = `pi_${uid()}`;
    const piB = `pi_${uid()}`;
    const email = { email: "dup@dup-agency.com" } as Stripe.Checkout.Session.CustomerDetails;
    await onCheckoutCompleted(fakeStripe, session(o.id, { amount_total: 39900, payment_intent: piA, customer_details: email }));
    const ag = (await order(o.id)).agencyId!;
    expect((await agency(ag)).creditsSnapshot).toBe(10);

    // A recovery copy of the same session is paid too: flagged once, remembered, nothing else changes.
    sessionsByPi.set(piB, o.id);
    const copy = session(o.id, { amount_total: 39900, payment_intent: piB, customer_details: email });
    await onCheckoutCompleted(fakeStripe, copy);
    await onCheckoutCompleted(fakeStripe, copy);
    expect(mocks.alerts.filter((a) => a.startsWith("Duplicate payment"))).toHaveLength(1);
    expect((await order(o.id)).metadata).toMatchObject({ duplicatePayments: [piB] });

    // The owner refunds the duplicate as told; it's also disputed. The original stays paid with all its credits.
    await onRefund(fakeStripe, { payment_intent: piB, amount: 39900, amount_refunded: 39900 } as Stripe.Charge);
    await onDispute(fakeStripe, { id: "dp_dup", payment_intent: piB, amount: 39900, status: "needs_response", balance_transactions: [{ fee: 1500 }] } as unknown as Stripe.Dispute);
    const after = await order(o.id);
    expect(after.status).toBe("paid");
    expect(after.refundedCents).toBe(0);
    expect(after.stripePaymentIntentId).toBe(piA);
    expect((after.metadata as { dispute?: unknown }).dispute).toBeUndefined();
    expect((await agency(ag)).creditsSnapshot).toBe(10);
    expect(mocks.alerts.some((a) => a.startsWith("Dispute needs_response on a duplicate payment"))).toBe(true);

    // Even without the remembered list, a session lookup that leads to an order paid with another payment is refused.
    const piC = `pi_${uid()}`;
    sessionsByPi.set(piC, o.id);
    await onRefund(fakeStripe, { payment_intent: piC, amount: 39900, amount_refunded: 39900 } as Stripe.Charge);
    expect((await order(o.id)).status).toBe("paid");
  });

  it("an early partial refund is reflected in the pack's credits and the commission once the pack is fulfilled", async () => {
    const [referrer] = await db.insert(schema.agencies).values({ domain: `ref3-${uid()}.io`, contactEmail: "ref3@ref.io", refCode: `e${uid()}`.slice(0, 10) }).returning();
    const o = await packOrder("agency3", { email: "part@part-agency.com", agencyDomain: `part-${uid()}.com`, ref: referrer.refCode });
    const pi = `pi_${uid()}`;
    sessionsByPi.set(pi, o.id);
    await onRefund(fakeStripe, { payment_intent: pi, amount: 12900, amount_refunded: 4300 } as Stripe.Charge);
    await onCheckoutCompleted(fakeStripe, session(o.id, { amount_total: 12900, payment_intent: pi, customer_details: { email: "part@part-agency.com" } as Stripe.Checkout.Session.CustomerDetails }));
    const done = await order(o.id);
    expect(done.status).toBe("partially_refunded");
    expect(done.refundedCents).toBe(4300);
    const ag = await agency(done.agencyId!);
    expect(ag.creditsSnapshot).toBe(2);
    expect(ag.creditsTeaser).toBe(4);
    expect(done.metadata).toMatchObject({ creditsRevoked: { snapshot: 1, pro: 0, teaser: 2 } });
    const rows = await db.select().from(schema.costLedger).where(eq(schema.costLedger.orderId, o.id));
    expect(Math.round(rows.reduce((s, r) => s + Number(r.costUsd), 0) * 100)).toBe(2580);
  });

  it("a dispute that arrives before checkout.session.completed is kept and replayed; the pack is delivered once it's won", async () => {
    const o = await packOrder("agency3", { email: "ed@early-dispute.com", agencyDomain: `edisp-${uid()}.com` });
    const pi = `pi_${uid()}`;
    sessionsByPi.set(pi, o.id);
    const dispute = (status: string) => ({ id: "dp_early", payment_intent: pi, amount: 12900, status, balance_transactions: [{ fee: 1500 }] }) as unknown as Stripe.Dispute;
    await onDispute(fakeStripe, dispute("needs_response"));
    expect((await order(o.id)).status).toBe("pending");
    await onCheckoutCompleted(fakeStripe, session(o.id, { amount_total: 12900, payment_intent: pi, customer_details: { email: "ed@early-dispute.com" } as Stripe.Checkout.Session.CustomerDetails }));
    let d = await order(o.id);
    expect(d.status).toBe("disputed");
    expect(d.metadata).toMatchObject({ dispute: { id: "dp_early", status: "needs_response", feeCents: 1500, amountCents: 12900 } });
    expect(d.agencyId).toBeNull(); // the money is held: nothing delivered yet
    expect(mocks.welcomes).toEqual([]);

    await onDispute(fakeStripe, dispute("won"));
    d = await order(o.id);
    expect(d.status).toBe("paid");
    expect((await agency(d.agencyId!)).creditsSnapshot).toBe(3);
    expect(mocks.welcomes).toEqual(["ed@early-dispute.com"]);
  });
});
