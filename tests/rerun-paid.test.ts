/**
 * Paid re-runs ($39): eligibility (pure), the chained child, its order's kind restored on payment, duplicate payments,
 * and the slot ladder never moving for re-runs. Runs against a real embedded Postgres (PGlite).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-rerunpaid-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.RERUN_FROM_DAYS_OVERRIDE;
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
import { extraRerunEligibility, extraRerunOffer, newestComplete, type ChainNode, type ExtraRerunSubject } from "@/lib/rerun";
import { onCheckoutCompleted } from "@/lib/fulfill";
import { liveSlots } from "@/lib/slots";
import { START_SLOTS } from "@/lib/ladder";
import { rerunCheckout } from "@/app/api/checkout/rerun";

const DAY = 864e5;
const NOW = new Date("2027-01-10T12:00:00Z").getTime();
const ago = (days: number) => new Date(NOW - days * DAY);

/* ---------------------------------------------- pure ---------------------------------------------- */

function node(o: Partial<ChainNode> = {}): ChainNode {
  return { id: "a", kind: "pro", status: "complete", source: null, agencyId: null, parentReportId: null, completedAt: ago(20), createdAt: ago(20), accessToken: "tok", ...o };
}
const subj = (o: Partial<ExtraRerunSubject> = {}): ExtraRerunSubject => ({ ...node(o), orderStatus: "paid", addons: [], ...o });
const reason = (r: ReturnType<typeof extraRerunEligibility>) => (r.ok ? "ok" : r.reason);

describe("extraRerunEligibility (pure)", () => {
  it("refuses unpaid, unfinished, agency and free reports", () => {
    expect(reason(extraRerunEligibility(subj({ orderStatus: "refunded", completedAt: ago(70) }), [], NOW))).toBe("not_paid");
    expect(reason(extraRerunEligibility(subj({ orderStatus: null }), [], NOW))).toBe("not_paid");
    expect(reason(extraRerunEligibility(subj({ status: "scoring" }), [], NOW))).toBe("not_complete");
    expect(reason(extraRerunEligibility(subj({ agencyId: "ag" }), [], NOW))).toBe("agency");
    expect(reason(extraRerunEligibility(subj({ kind: "teaser" }), [], NOW))).toBe("kind");
  });
  it("must be the newest complete run of its chain, with no re-run being built", () => {
    const parent = subj({ id: "p", completedAt: ago(30) });
    const child = node({ id: "c", source: "rerun", parentReportId: "p", completedAt: ago(10) });
    const r = extraRerunEligibility(parent, [parent, child], NOW);
    expect(reason(r)).toBe("not_newest");
    expect(!r.ok && r.newest?.id).toBe("c");
    expect(reason(extraRerunEligibility(parent, [parent, { ...child, status: "running_engines" }], NOW))).toBe("running");
    expect(reason(extraRerunEligibility(parent, [parent, { ...child, status: "failed" }], NOW))).toBe("child_failed");
  });
  it("opens 7 days after the report completed", () => {
    const r = extraRerunEligibility(subj({ source: "rerun", parentReportId: "x", completedAt: ago(3) }), [], NOW);
    expect(reason(r)).toBe("too_early");
    expect(!r.ok && r.availableFrom?.getTime()).toBe(ago(3).getTime() + 7 * DAY);
  });
  it("points to the free included re-run while it's still available", () => {
    expect(reason(extraRerunEligibility(subj({ completedAt: ago(20) }), [], NOW))).toBe("included_available");
    expect(reason(extraRerunEligibility(subj({ kind: "snapshot", addons: ["rerun"], completedAt: ago(20) }), [], NOW))).toBe("included_available");
  });
  it("is eligible after the included re-run expired, for a Snapshot without the add-on, and for a re-run from day 7", () => {
    expect(extraRerunEligibility(subj({ completedAt: ago(61) }), [], NOW).ok).toBe(true);
    expect(extraRerunEligibility(subj({ kind: "snapshot", addons: [], completedAt: ago(8) }), [], NOW).ok).toBe(true);
    expect(extraRerunEligibility(subj({ source: "rerun", parentReportId: "x", completedAt: ago(7.5) }), [], NOW).ok).toBe(true);
    // An abandoned $39 checkout (unpaid child) neither blocks nor uses up anything.
    const p = subj({ id: "p", kind: "snapshot", completedAt: ago(9) });
    expect(extraRerunEligibility(p, [p, node({ id: "c", source: "rerun", parentReportId: "p", status: "awaiting_payment", completedAt: null })], NOW).ok).toBe(true);
  });
  it("refuses a Snapshot chain that was upgraded to Pro (being built or complete), and points to the Pro Report", () => {
    const snap = subj({ id: "s", kind: "snapshot", addons: [], completedAt: ago(20) });
    const pro = node({ id: "u", kind: "pro", source: "upgrade", parentReportId: "s", completedAt: ago(5) });
    const r = extraRerunEligibility(snap, [snap], NOW, pro);
    expect(reason(r)).toBe("upgraded");
    expect(!r.ok && r.upgradedTo?.id).toBe("u");
    expect(reason(extraRerunEligibility(snap, [snap], NOW, { ...pro, status: "queued", completedAt: null }))).toBe("upgraded");
    // A $39 re-run of that Snapshot is refused too: its chain was upgraded.
    const child = subj({ id: "c", kind: "snapshot", source: "rerun", parentReportId: "s", completedAt: ago(9) });
    expect(reason(extraRerunEligibility(child, [snap, child], NOW, pro))).toBe("upgraded");
    // An unpaid upgrade draft (checkout abandoned) changes nothing.
    expect(extraRerunEligibility(snap, [snap], NOW, { ...pro, status: "awaiting_payment", completedAt: null }).ok).toBe(true);
    expect(extraRerunEligibility(snap, [snap], NOW, null).ok).toBe(true);
  });
  it("newestComplete follows the chain, not the clock", () => {
    const a = node({ id: "a", completedAt: ago(40) });
    const b = node({ id: "b", source: "rerun", parentReportId: "a", completedAt: ago(30) });
    const c = node({ id: "c", source: "rerun", parentReportId: "b", completedAt: ago(10) });
    const d = node({ id: "d", source: "rerun", parentReportId: "c", status: "queued", completedAt: null });
    expect(newestComplete([d, c, a, b])?.id).toBe("c");
  });
});

/* -------------------------------------------- database -------------------------------------------- */

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
let n = 0;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

async function paidReport(o: { kind?: "snapshot" | "pro"; daysAgo?: number; addons?: string[]; email?: string; domain?: string } = {}) {
  const email = o.email ?? `buyer-${uid()}@acme.com`;
  const domain = o.domain ?? `acme-${uid()}.com`;
  const [order] = await db
    .insert(schema.orders)
    .values({ tier: o.kind ?? "pro", amountCents: 4900, status: "paid", paidAt: new Date(Date.now() - (o.daysAgo ?? 70) * DAY), addons: o.addons ?? [], metadata: { email, domain, kind: o.kind ?? "pro" } })
    .returning();
  const done = new Date(Date.now() - (o.daysAgo ?? 70) * DAY);
  const [r] = await db
    .insert(schema.reports)
    .values({ kind: o.kind ?? "pro", domain, email, status: "complete", accessToken: `tok-${uid()}-long`, orderId: order.id, completedAt: done, createdAt: done, competitors: [{ key: "rival", name: "Rival", domain: "rival.com" }], planState: { "fix:abc": true, "outreach:1": true } })
    .returning();
  await db.update(schema.orders).set({ reportId: r.id }).where(eq(schema.orders.id, order.id));
  await db.insert(schema.prompts).values(Array.from({ length: 12 }, (_, i) => ({ reportId: r.id, text: `question ${i}`, intent: "recommendation", position: i })));
  return r;
}
const report = async (id: string) => (await db.select().from(schema.reports).where(eq(schema.reports.id, id)))[0];
const childOf = async (id: string) => (await db.select().from(schema.reports).where(eq(schema.reports.parentReportId, id)))[0];
async function complete(id: string, daysAgo: number) {
  await db.update(schema.reports).set({ status: "complete", completedAt: new Date(Date.now() - daysAgo * DAY) }).where(eq(schema.reports.id, id));
}
function session(orderId: string, amount = 3900): Stripe.Checkout.Session {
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
  } as unknown as Stripe.Checkout.Session;
}
const fakeStripe = { paymentIntents: { retrieve: async () => ({ latest_charge: null }) } } as unknown as Stripe;

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-rerunpaid-")) fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => {
  mocks.alerts.length = 0;
  mocks.kickoffs.length = 0;
});

describe("paid re-run checkout (no Stripe: the dev path)", () => {
  it("creates exactly one chained child of the newest run, with the parent's questions, competitors and ticked fixes", async () => {
    const orig = await paidReport({ kind: "pro", daysAgo: 70 }); // included re-run expired
    const res = await rerunCheckout({ rerunOf: orig.id, token: orig.accessToken });
    expect(res.status).toBe(200);
    const child = await childOf(orig.id);
    expect(child.source).toBe("rerun");
    expect(child.kind).toBe("pro");
    expect(child.status).toBe("queued");
    expect(child.planState).toEqual({ "fix:abc": true });
    expect(child.competitors).toEqual(orig.competitors);
    expect(await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, child.id))).toHaveLength(12);
    const [o] = await db.select().from(schema.orders).where(eq(schema.orders.reportId, child.id));
    expect(o.tier).toBe("rerun");
    expect(o.amountCents).toBe(3900);
    expect(o.metadata).toMatchObject({ kind: "pro", rerunOf: orig.id, domain: orig.domain });
    expect(mocks.kickoffs).toEqual([child.id]);
    // A second click while it's being built: refused, no second child.
    const again = await rerunCheckout({ rerunOf: orig.id, token: orig.accessToken });
    expect(again.status).toBe(409);
    expect((await db.select().from(schema.reports).where(eq(schema.reports.parentReportId, orig.id))).length).toBe(1);
  });

  it("always parents a re-run to the newest run: the older report is refused, the newest gets the child", async () => {
    const orig = await paidReport({ kind: "snapshot", daysAgo: 40 });
    await rerunCheckout({ rerunOf: orig.id, token: orig.accessToken });
    const first = await childOf(orig.id);
    await complete(first.id, 8);
    const old = await rerunCheckout({ rerunOf: orig.id, token: orig.accessToken });
    expect(old.status).toBe(409);
    expect((await old.json()).code).toBe("not_newest");
    const ok = await rerunCheckout({ rerunOf: first.id, token: first.accessToken });
    expect(ok.status).toBe(200);
    const second = await childOf(first.id);
    expect(second.parentReportId).toBe(first.id);
    expect(second.kind).toBe("snapshot");
  });

  it("rejects a wrong token and a report whose included re-run is still free", async () => {
    const r = await paidReport({ kind: "pro", daysAgo: 20 });
    expect((await rerunCheckout({ rerunOf: r.id, token: "wrong-token-xx" })).status).toBe(404);
    const res = await rerunCheckout({ rerunOf: r.id, token: r.accessToken });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("included_available");
  });

  it("an upgraded Snapshot offers its Pro Report instead of a $39 re-run, and its re-run link is refused", async () => {
    const snap = await paidReport({ kind: "snapshot", daysAgo: 20 });
    expect(await extraRerunOffer(snap)).toMatchObject({ state: "offer", variant: "addon" });
    const [pro] = await db
      .insert(schema.reports)
      .values({ kind: "pro", domain: snap.domain, email: snap.email, status: "awaiting_payment", source: "upgrade", parentReportId: snap.id, accessToken: `tok-${uid()}-long` })
      .returning();
    // Unpaid upgrade draft: nothing changes yet.
    expect(await extraRerunOffer(snap)).toMatchObject({ state: "offer", variant: "addon" });
    await db.update(schema.reports).set({ status: "complete", completedAt: new Date() }).where(eq(schema.reports.id, pro.id));
    const offer = await extraRerunOffer(snap);
    expect(offer).toMatchObject({ state: "upgraded" });
    expect(offer?.href).toBe(`/r/${pro.id}?t=${encodeURIComponent(pro.accessToken)}#rerun`);
    const res = await rerunCheckout({ rerunOf: snap.id, token: snap.accessToken });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("upgraded");
    expect(await childOf(snap.id)).toMatchObject({ id: pro.id }); // no re-run child was created
  });
});

describe("paid re-run fulfilment", () => {
  async function pendingRerun(parentKind: "snapshot" | "pro") {
    const parent = await paidReport({ kind: parentKind, daysAgo: 70 });
    // Tampered child kind: the paid order's metadata.kind (the parent's) must win.
    const [child] = await db
      .insert(schema.reports)
      .values({ kind: parentKind === "snapshot" ? "pro" : "snapshot", domain: parent.domain, email: parent.email, status: "awaiting_payment", source: "rerun", parentReportId: parent.id, accessToken: `tok-${uid()}-long` })
      .returning();
    const mk = async () =>
      (await db.insert(schema.orders).values({ tier: "rerun", reportId: child.id, amountCents: 3900, metadata: { kind: parentKind, rerunOf: parent.id, email: parent.email, domain: parent.domain, listCents: 3900 } }).returning())[0];
    return { parent, child, mk };
  }

  it("queues the child with the parent's kind from the order", async () => {
    const { child, mk } = await pendingRerun("snapshot");
    const o = await mk();
    await onCheckoutCompleted(fakeStripe, session(o.id));
    const c = await report(child.id);
    expect(c.status).toBe("queued");
    expect(c.kind).toBe("snapshot");
    expect(c.orderId).toBe(o.id);
    expect(mocks.kickoffs).toEqual([child.id]);
  });

  it("a second paid order for the same re-run raises the existing admin alert, and builds nothing twice", async () => {
    const { child, mk } = await pendingRerun("pro");
    const a = await mk();
    const b = await mk();
    await onCheckoutCompleted(fakeStripe, session(a.id));
    await onCheckoutCompleted(fakeStripe, session(b.id));
    expect((await report(child.id)).orderId).toBe(a.id);
    expect(mocks.kickoffs).toEqual([child.id]);
    expect(mocks.alerts.some((x) => x.startsWith("Second payment for one report"))).toBe(true);
  });

  it("re-runs never move the slot ladder", async () => {
    const before = await liveSlots();
    for (let i = 0; i < 25; i++) {
      await db.insert(schema.orders).values({ tier: "rerun", amountCents: 3900, status: "paid", livemode: true, paidAt: new Date(), metadata: { kind: i % 2 ? "pro" : "snapshot" } });
    }
    const after = await liveSlots();
    expect(after).toEqual(before);
    expect(after.pro.priceCents).toBe(START_SLOTS.pro.priceCents);
    expect(after.snapshot.priceCents).toBe(START_SLOTS.snapshot.priceCents);
  });
});
