/**
 * Launch broadcast (lib/broadcast.ts) against a real embedded Postgres: who's in the audience, dedupe, consent scope,
 * unsubscribes, "SEND" confirmation, and that a double click / retry / parallel batch never emails anyone twice.
 */
import fs from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-broadcast-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.RESEND_API_KEY;
  delete process.env.BROADCAST_CONSENT_SINCE;
  delete process.env.BROADCAST_CONSENT_FORMS;
  process.env.BROADCAST_LOG_ONLY = "1"; // no RESEND_API_KEY here: allowed only outside production with this flag
  process.env.POSTAL_ADDRESS = "1 Test St, Testville";
  process.env.SESSION_SECRET = "test-secret-0123456789abcdefghijklmnopqrstuvwxyz";
  process.env.ADMIN_EMAIL = "founder@example.org";
  return { dir: d };
});

const mail = vi.hoisted(() => ({
  sent: [] as { to: string; subject: string; text: string; key?: string }[],
  /** Definitely refused (Resend 4xx). */
  fail: new Set<string>(),
  /** Ambiguous: Resend accepted it but the answer was lost (network error / 5xx). */
  lost: new Set<string>(),
  optedOut: new Set<string>(),
}));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  sendMarketingStatus: vi.fn(async (to: string, subject: string, text: string, opts: { idempotencyKey?: string } = {}) => {
    const e = to.toLowerCase();
    if (mail.optedOut.has(e)) return "unsubscribed";
    if (mail.fail.has(e)) return "rejected";
    mail.sent.push({ to, subject, text, key: opts.idempotencyKey });
    return mail.lost.has(e) ? "unknown" : "sent";
  }),
}));

import { getDb, schema } from "@/lib/db";
import {
  BROADCAST,
  DEFAULT_DRAFT,
  buildAudience,
  buildVars,
  campaignProgress,
  consentForms,
  consentSince,
  covered,
  dealEnd,
  getAudience,
  isInternalEmail,
  loadDraft,
  notReady,
  renderBroadcast,
  sendBroadcastBatch,
  sendBroadcastTest,
  stepKey,
  type Candidate,
  type Vars,
} from "@/lib/broadcast";
import { emailKey } from "@/lib/nurture";
import { START_SLOTS } from "@/lib/ladder";

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
const NOW = Date.parse("2026-12-29T18:00:00Z");
const SINCE = new Date("2026-12-29T00:00:00Z");
const VARS: Vars = { ph: "PH LINE", deal: "", prices: "PRICES LINE", licenses: "LICENSES LINE", check: "https://x/check", sign: "Sam" };
const ALL_FORMS = ["free_check", "checkout"] as const;
const deps = (extra: object = {}) => ({ now: () => NOW, sleep: async () => {}, vars: VARS, since: SINCE, forms: [...ALL_FORMS], ...extra });
const at = (iso: string) => new Date(iso);

beforeAll(async () => {
  db = await getDb();
});
afterAll(() => fs.rmSync(env.dir, { recursive: true, force: true }));
beforeEach(async () => {
  mail.sent.length = 0;
  mail.fail.clear();
  mail.lost.clear();
  mail.optedOut.clear();
  for (const t of [schema.reports, schema.orders, schema.events, schema.rateLimits, schema.emailOptouts]) await db.delete(t);
});

async function lead(email: string, o: { consent?: boolean; consentAt?: Date; source?: string; kind?: string; agency?: boolean } = {}) {
  await db.insert(schema.reports).values({
    kind: o.kind ?? "teaser",
    domain: "acme.com",
    accessToken: "t",
    status: "complete",
    email,
    source: o.source ?? "organic",
    marketingConsent: o.consent ?? true,
    consentAt: (o.consent ?? true) ? (o.consentAt ?? at("2026-12-29T10:00:00Z")) : null,
    ...(o.agency ? { agencyId: "00000000-0000-0000-0000-000000000001" } : {}),
  });
}
async function buyer(email: string, o: { consent?: boolean; status?: string; createdAt?: Date } = {}) {
  await db.insert(schema.orders).values({
    tier: "pro",
    amountCents: 4900,
    status: o.status ?? "paid",
    livemode: true,
    metadata: { email, consent: o.consent ?? true },
    createdAt: o.createdAt ?? at("2026-12-29T11:00:00Z"),
  });
}

describe("audience (pure)", () => {
  const c = (email: string, iso = "2026-12-29T10:00:00Z", source: Candidate["source"] = "free_check"): Candidate => ({ email, consentAt: at(iso), source });

  it("dedupes by canonical email and keeps the newest address", () => {
    const a = buildAudience([c("Ann.Lee+x@gmail.com", "2026-12-29T09:00:00Z"), c("annlee@googlemail.com", "2026-12-29T12:00:00Z", "checkout"), c("bob@acme.io")], new Set());
    expect(a.people.map((p) => p.canonical)).toEqual(["annlee@gmail.com", "bob@acme.io"]);
    const ann = a.people[0];
    expect(ann.email).toBe("annlee@googlemail.com");
    expect(ann.sources).toEqual(["checkout", "free_check"]);
    expect(ann.consentAt.toISOString()).toBe("2026-12-29T12:00:00.000Z");
    expect(ann.eks).toContain(emailKey("ann.lee+x@gmail.com"));
  });

  it("drops ours, test and diagnostic addresses, invalid ones and unsubscribes", () => {
    const a = buildAudience(
      [c("me@whythem.dev"), c("x@mail.whythem.dev"), c("diagnostic@gmail.com"), c("test@acme.io"), c("test+1@acme.io"), c("a@example.com"), c("a@foo.test"), c("nope"), c("gone+news@acme.io"), c("tess@acme.io")],
      new Set(["gone@acme.io"]),
    );
    expect(a.people.map((p) => p.email)).toEqual(["tess@acme.io"]);
    expect(a.excluded).toEqual({ internal: 6, unsubscribed: 1, invalid: 1 }); // test@ and test+1@ are one person
  });

  it("isInternalEmail keeps real people whose name starts with 'test'", () => {
    expect(isInternalEmail("tester@acme.io")).toBe(false);
    expect(isInternalEmail("testing@acme.io")).toBe(true);
    expect(isInternalEmail("hello@whythem.dev")).toBe(true);
  });

  it("covers only people who opted in since the consent wording changed; nobody when it's unset", () => {
    const a = buildAudience([c("old@acme.io", "2026-12-20T00:00:00Z"), c("new@acme.io", "2026-12-29T10:00:00Z")], new Set());
    expect(covered(a.people, null, [...ALL_FORMS])).toEqual([]);
    expect(covered(a.people, SINCE, [])).toEqual([]);
    expect(covered(a.people, SINCE, [...ALL_FORMS]).map((p) => p.email)).toEqual(["new@acme.io"]);
    expect(consentSince("")).toBeNull();
    expect(consentSince("garbage")).toBeNull();
    expect(consentSince("2026-12-29T00:00:00Z")?.toISOString()).toBe("2026-12-29T00:00:00.000Z");
  });

  it("decides coverage per opt-in form: a later tick on a form whose wording wasn't updated never pulls in an old consent", () => {
    // Free check before the change; checkout tick after it, but only the free check form's wording was updated.
    const a = buildAudience([c("ann@acme.io", "2026-12-20T00:00:00Z", "free_check"), c("ann@acme.io", "2026-12-29T12:00:00Z", "checkout")], new Set());
    expect(a.people[0].consentAt.toISOString()).toBe("2026-12-29T12:00:00.000Z");
    expect(covered(a.people, SINCE, ["free_check"])).toEqual([]);
    expect(covered(a.people, SINCE, ["checkout"]).map((p) => p.email)).toEqual(["ann@acme.io"]);
    // Paid-report rows get their consent from the checkout box.
    const r = buildAudience([c("bo@acme.io", "2026-12-29T12:00:00Z", "report")], new Set());
    expect(covered(r.people, SINCE, ["free_check"])).toEqual([]);
    expect(covered(r.people, SINCE, ["checkout"])).toHaveLength(1);
    expect(consentForms("free_check, checkout,bogus")).toEqual(["free_check", "checkout"]);
    expect(consentForms(undefined)).toEqual([]);
  });
});

describe("the email (pure)", () => {
  it("states the deal truthfully and drops empty placeholders", () => {
    expect(dealEnd("2027-01-01T08:00:00Z")).toBe("Friday, January 1, 12:00am PT (so through Thursday, December 31)");
    const v = buildVars({ now: NOW, slots: START_SLOTS, deal: { code: "HUNTED", percentOff: 25, expiresAt: "2027-01-01T08:00:00Z", maxUses: 100 }, phUrl: "https://www.producthunt.com/products/whythem", appUrl: "https://www.whythem.dev", campaignId: "ph-launch", sign: "Sam" });
    expect(v.ph).toContain("We launched on Product Hunt today");
    expect(v.deal).toBe("Launch deal: code HUNTED takes 25% off any order until Friday, January 1, 12:00am PT (so through Thursday, December 31) (enter it on the payment page). The code has 100 uses in total.");
    expect(v.prices).toContain("Snapshot is $9 (10 left at $9, then $19) and the Pro Report is $49 (10 left at $49, then $79)");
    expect(v.prices).toContain("the Snapshot rises with its own sales and always stays at least $30 below the Pro Report");
    expect(v.prices).not.toContain("each product rises");
    expect(v.licenses).toContain("/pricing#licenses");
    const later = buildVars({ now: Date.parse("2027-01-03T18:00:00Z"), slots: START_SLOTS, deal: null, phUrl: null, appUrl: "https://www.whythem.dev", campaignId: "x", sign: "Sam" });
    const r = renderBroadcast(DEFAULT_DRAFT, later);
    expect(r.body).not.toMatch(/\{\{|Product Hunt|HUNTED|\n\n\n/);
    expect(r.body).toContain("independent and not affiliated");
    expect(r.body).toContain("free check takes about a minute");
    expect(r.body.endsWith("Sam")).toBe(true);
  });
});

describe("sending", () => {
  it("refuses without SEND, and without a consent date", async () => {
    await lead("ann@acme.io");
    expect(await sendBroadcastBatch({ campaignId: "launch-1", confirm: "send", draft: DEFAULT_DRAFT }, deps())).toMatchObject({ ok: false, reason: "confirm" });
    expect(await sendBroadcastBatch({ campaignId: "launch-1", confirm: "", draft: DEFAULT_DRAFT }, deps())).toMatchObject({ ok: false, reason: "confirm" });
    expect(await sendBroadcastBatch({ campaignId: "launch-1", confirm: "SEND", draft: DEFAULT_DRAFT }, deps({ since: null }))).toMatchObject({ ok: false, reason: "consent_scope" });
    expect(await sendBroadcastBatch({ campaignId: "launch-1", confirm: "SEND", draft: DEFAULT_DRAFT }, deps({ forms: [] }))).toMatchObject({ ok: false, reason: "consent_scope" });
    expect(await sendBroadcastBatch({ campaignId: "Bad Key", confirm: "SEND", draft: DEFAULT_DRAFT }, deps())).toMatchObject({ ok: false, reason: "campaign" });
    expect(mail.sent).toEqual([]);
  });

  it("emails consenting leads and buyers once each, never non-consenting, unsubscribed, agency or internal ones", async () => {
    await lead("ann@acme.io");
    await lead("Ann+second@acme.io", { consentAt: at("2026-12-29T12:00:00Z") }); // same person
    await lead("noconsent@acme.io", { consent: false });
    await lead("old@acme.io", { consentAt: at("2026-12-01T00:00:00Z") }); // before the wording covered it
    await lead("client@agency.io", { agency: true });
    await lead("smoke@acme.io", { source: "smoke" });
    await lead("me@whythem.dev");
    await lead("gone@acme.io");
    await db.insert(schema.emailOptouts).values({ email: "gone@acme.io" });
    await buyer("bob@shop.io");
    await buyer("nobox@shop.io", { consent: false });
    await buyer("refunded@shop.io", { status: "refunded" });

    const a = await getAudience();
    expect(a.people.map((p) => p.canonical).sort()).toEqual(["ann@acme.io", "bob@shop.io", "old@acme.io"]);
    expect(a.excluded.unsubscribed).toBe(1);
    expect(a.excluded.internal).toBe(1);

    const r = await sendBroadcastBatch({ campaignId: "launch-1", confirm: " SEND ", draft: { subject: "Hello", body: "Hi\n\n{{prices}}\n\n{{deal}}\n\n{{sign}}" } }, deps());
    expect(r).toMatchObject({ ok: true, sent: 2, failed: 0, remaining: 0, total: 2, stoppedBy: "done" });
    expect(mail.sent.map((m) => m.to).sort()).toEqual(["ann+second@acme.io", "bob@shop.io"]);
    expect(mail.sent[0].text).toBe("Hi\n\nPRICES LINE\n\nSam");

    // Recorded as a nurture step, so the automatic follow-ups keep their one-a-day gap.
    const steps = await db.select({ props: schema.events.props }).from(schema.events);
    expect(steps.filter((s) => (s.props as { step?: string }).step === stepKey("launch-1"))).toHaveLength(2);
  });

  it("is idempotent: a second click, a retry or a parallel batch sends nobody twice", async () => {
    for (let i = 0; i < 5; i++) await lead(`p${i}@acme.io`);
    const input = { campaignId: "launch-2", confirm: "SEND", draft: DEFAULT_DRAFT };
    const [a, b] = await Promise.all([sendBroadcastBatch(input, deps()), sendBroadcastBatch(input, deps())]);
    const again = await sendBroadcastBatch(input, deps());
    expect(mail.sent).toHaveLength(5);
    expect(new Set(mail.sent.map((m) => m.to)).size).toBe(5);
    const sentTotal = [a, b, again].reduce((s, r) => s + (r.ok ? r.sent : 0), 0);
    expect(sentTotal).toBe(5);
    expect(again).toMatchObject({ ok: true, sent: 0, remaining: 0 });
    // A different campaign is a different email.
    expect(await sendBroadcastBatch({ ...input, campaignId: "launch-3" }, deps({ now: () => NOW + 2 * BROADCAST.PERSON_GAP_MS }))).toMatchObject({ ok: true, sent: 5 });
  });

  it("locks the text at the first batch", async () => {
    await lead("a1@acme.io");
    await lead("a2@acme.io");
    mail.fail.add("a2@acme.io");
    await sendBroadcastBatch({ campaignId: "launch-4", confirm: "SEND", draft: { subject: "First", body: "One" } }, deps());
    mail.fail.clear();
    await sendBroadcastBatch({ campaignId: "launch-4", confirm: "SEND", draft: { subject: "Edited", body: "Two" } }, deps());
    expect(mail.sent.map((m) => m.subject)).toEqual(["First", "First"]);
    expect((await loadDraft("launch-4")).locked).toBe(true);
  });

  it("refuses to send without RESEND_API_KEY in production (and locally unless BROADCAST_LOG_ONLY=1)", () => {
    expect(notReady({ resend: false, prod: true, logOnly: true }).join(" ")).toMatch(/RESEND_API_KEY is not set: nothing would be delivered/);
    expect(notReady({ resend: false, prod: false, logOnly: false }).join(" ")).toMatch(/BROADCAST_LOG_ONLY=1/);
    expect(notReady({ resend: false, prod: false, logOnly: true })).toEqual([]);
    expect(notReady({ resend: true, prod: true, logOnly: false })).toEqual([]);
  });

  it("treats only a definite Resend refusal as not sent (409 = idempotency key already used)", async () => {
    const { definitelyNotSent } = await import("@/lib/email");
    expect([400, 403, 422, 429].map(definitelyNotSent)).toEqual([true, true, true, true]);
    expect([409, 500, 502, null, undefined].map(definitelyNotSent)).toEqual([false, false, false, false, false]);
  });

  it("passes the claim key to Resend as its idempotency key", async () => {
    await lead("idem@acme.io");
    await sendBroadcastBatch({ campaignId: "launch-10", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    expect(mail.sent[0].key).toMatch(/^bc:launch-10:[0-9a-f]{24}$/);
  });

  it("never retries an ambiguous failure (the email may have gone out)", async () => {
    await lead("lost@acme.io");
    mail.lost.add("lost@acme.io");
    const r1 = await sendBroadcastBatch({ campaignId: "launch-11", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    expect(r1).toMatchObject({ ok: true, sent: 0, unsure: 1, failed: 0, remaining: 0 });
    mail.lost.clear();
    const r2 = await sendBroadcastBatch({ campaignId: "launch-11", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    expect(r2).toMatchObject({ ok: true, sent: 0, remaining: 0 });
    expect(mail.sent).toHaveLength(1);
  });

  it("still knows who got it if the claim rows were purged", async () => {
    await lead("kept@acme.io");
    await lead("left@acme.io");
    mail.optedOut.add("left@acme.io");
    await sendBroadcastBatch({ campaignId: "launch-12", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    await db.delete(schema.rateLimits); // e.g. a future cleanup job
    mail.optedOut.clear();
    const r = await sendBroadcastBatch({ campaignId: "launch-12", confirm: "SEND", draft: DEFAULT_DRAFT }, deps({ now: () => NOW + 2 * BROADCAST.PERSON_GAP_MS }));
    expect(r).toMatchObject({ ok: true, sent: 0, remaining: 0 });
    expect(mail.sent.map((m) => m.to)).toEqual(["kept@acme.io"]);
    expect((await campaignProgress("launch-12", (await getAudience()).people, NOW)).sent).toBe(2);
  });

  it("retries a failed send next time, but never someone who unsubscribed meanwhile", async () => {
    await lead("flaky@acme.io");
    await lead("leaver@acme.io");
    mail.fail.add("flaky@acme.io");
    mail.optedOut.add("leaver@acme.io");
    const r1 = await sendBroadcastBatch({ campaignId: "launch-5", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    expect(r1).toMatchObject({ ok: true, sent: 0, failed: 1, unsubscribed: 1, remaining: 1 });
    mail.fail.clear();
    mail.optedOut.clear();
    const r2 = await sendBroadcastBatch({ campaignId: "launch-5", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    expect(r2).toMatchObject({ ok: true, sent: 1, remaining: 0 });
    expect(mail.sent.map((m) => m.to)).toEqual(["flaky@acme.io"]);
  });

  it("waits for the one-email-a-day gap and continues later", async () => {
    await lead("recent@acme.io");
    await db.insert(schema.events).values({ name: "nurture_sent", props: { ek: emailKey("recent@acme.io"), step: "tips1", at: NOW - 3600e3 } });
    const r = await sendBroadcastBatch({ campaignId: "launch-6", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    expect(r).toMatchObject({ ok: true, sent: 0, waiting: 1, remaining: 1 });
    const p = await campaignProgress("launch-6", (await getAudience()).people, NOW);
    expect(p).toMatchObject({ total: 1, sent: 0, waiting: 1, remaining: 1 });
    const r2 = await sendBroadcastBatch({ campaignId: "launch-6", confirm: "SEND", draft: DEFAULT_DRAFT }, deps({ now: () => NOW + BROADCAST.PERSON_GAP_MS }));
    expect(r2).toMatchObject({ ok: true, sent: 1, remaining: 0 });
  });

  it("stops at the batch size and reports what's left", async () => {
    const n = BROADCAST.BATCH_MAX + 3;
    await db.insert(schema.reports).values(
      Array.from({ length: n }, (_, i) => ({ kind: "teaser", domain: "acme.com", accessToken: "t", status: "complete", email: `bulk${i}@acme.io`, marketingConsent: true, consentAt: at("2026-12-29T10:00:00Z") })),
    );
    const r = await sendBroadcastBatch({ campaignId: "launch-7", confirm: "SEND", draft: DEFAULT_DRAFT }, deps());
    expect(r).toMatchObject({ ok: true, sent: BROADCAST.BATCH_MAX, remaining: 3, stoppedBy: "batch" });
    expect(await sendBroadcastBatch({ campaignId: "launch-7", confirm: "SEND", draft: DEFAULT_DRAFT }, deps())).toMatchObject({ ok: true, sent: 3, remaining: 0 });
  });

  it("stops before the time budget runs out", async () => {
    for (let i = 0; i < 3; i++) await lead(`slow${i}@acme.io`);
    let t = NOW;
    const r = await sendBroadcastBatch({ campaignId: "launch-8", confirm: "SEND", draft: DEFAULT_DRAFT }, deps({ now: () => t, sleep: async () => void (t += BROADCAST.TIME_BUDGET_MS + 1) }));
    expect(r).toMatchObject({ ok: true, sent: 1, remaining: 2, stoppedBy: "time" });
  });

  it("sends a test to the admin only", async () => {
    await lead("ann@acme.io");
    const r = await sendBroadcastTest({ campaignId: "launch-9", draft: DEFAULT_DRAFT }, { vars: VARS });
    expect(r.ok).toBe(true);
    expect(mail.sent.map((m) => m.to)).toEqual(["founder@example.org"]);
    expect(mail.sent[0].subject.startsWith("[Test] ")).toBe(true);
    expect((await campaignProgress("launch-9", (await getAudience()).people, NOW)).sent).toBe(0);
  });
});
