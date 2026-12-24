/**
 * Agency re-runs (lib/agency-rerun.ts) against a real embedded Postgres: the child is chained to the newest run, the
 * credit is spent with it and returned once if it fails, and only the newest complete run, 7+ days old, can be re-run.
 */
import fs from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-agency-rerun-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  return d;
});
vi.mock("@/lib/reports", () => ({ track: vi.fn(async () => {}) }));

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { agencyRerunEligibility, returnFailedRerunCredits, startAgencyRerun, trendOf } from "@/lib/agency-rerun";

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
const DAY = 864e5;
const kicked: string[] = [];
const kick = async (id: string) => void kicked.push(id);

async function agency(snap = 2, pro = 1) {
  const [a] = await db.insert(schema.agencies).values({ agencyName: "A", creditsSnapshot: snap, creditsPro: pro }).returning();
  return a;
}
async function credits(id: string) {
  const [a] = await db.select().from(schema.agencies).where(eq(schema.agencies.id, id));
  return { snapshot: a.creditsSnapshot, pro: a.creditsPro };
}
async function report(agencyId: string | null, o: Partial<typeof schema.reports.$inferInsert> = {}) {
  const [r] = await db
    .insert(schema.reports)
    .values({
      kind: "snapshot",
      domain: "client.example",
      accessToken: `t-${Math.random()}`,
      status: "complete",
      agencyId,
      email: "notify@agency.example",
      whiteLabel: { agencyName: "A", primaryColor: "#123456" },
      competitors: [{ key: "rival", name: "Rival", domain: "rival.example" }],
      planState: { "fix:robots": true, "content:1": true, "fix:faq": false },
      completedAt: new Date(Date.now() - 10 * DAY),
      ...o,
    })
    .returning();
  await db.insert(schema.prompts).values([
    { reportId: r.id, text: "best crm for startups", intent: "recommendation", position: 0 },
    { reportId: r.id, text: "client.example reviews", intent: "branded", position: 1 },
  ]);
  return r;
}
const get = async (id: string) => (await db.select().from(schema.reports).where(eq(schema.reports.id, id)))[0];

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("agencyRerunEligibility", () => {
  const now = new Date("2026-12-24T00:00:00Z");
  const base = { agencyId: "a", kind: "pro", status: "complete", completedAt: new Date(now.getTime() - 8 * DAY), createdAt: new Date(now.getTime() - 8 * DAY) };
  it("allows a complete agency Snapshot or Pro from day 7, newest only", () => {
    expect(agencyRerunEligibility(base, false, now)).toEqual({ ok: true, credit: "pro" });
    expect(agencyRerunEligibility({ ...base, kind: "snapshot" }, false, now)).toEqual({ ok: true, credit: "snapshot" });
    expect(agencyRerunEligibility(base, true, now)).toMatchObject({ ok: false, reason: "not_newest" });
    expect(agencyRerunEligibility({ ...base, kind: "teaser" }, false, now)).toMatchObject({ reason: "kind" });
    expect(agencyRerunEligibility({ ...base, status: "running" }, false, now)).toMatchObject({ reason: "not_complete" });
    expect(agencyRerunEligibility({ ...base, agencyId: null }, false, now)).toMatchObject({ reason: "not_agency" });
    const early = agencyRerunEligibility({ ...base, completedAt: new Date(now.getTime() - 3 * DAY) }, false, now);
    expect(early).toMatchObject({ ok: false, reason: "too_early" });
  });
});

describe("startAgencyRerun", () => {
  it("creates one chained child, spends 1 credit of the report's kind, copies questions and settings", async () => {
    const a = await agency(2, 1);
    const p = await report(a.id, { kind: "pro" });
    const res = await startAgencyRerun(a.id, p.id, kick);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(await credits(a.id)).toEqual({ snapshot: 2, pro: 0 });
    const c = await get(res.childId);
    expect(c).toMatchObject({ kind: "pro", status: "queued", source: "rerun", parentReportId: p.id, agencyId: a.id, orderId: null, email: "notify@agency.example", domain: "client.example" });
    expect(c.whiteLabel).toEqual(p.whiteLabel);
    expect(c.competitors).toEqual(p.competitors);
    expect(c.planState).toEqual({ "fix:robots": true });
    expect(c.accessToken).not.toBe(p.accessToken);
    const qs = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, c.id)).orderBy(schema.prompts.position);
    expect(qs.map((q) => q.text)).toEqual(["best crm for startups", "client.example reviews"]);
    expect(kicked).toContain(c.id);
  });

  it("chains to the newest run and refuses the older one", async () => {
    const a = await agency(3, 0);
    const p = await report(a.id);
    const first = await startAgencyRerun(a.id, p.id, kick);
    if (!first.ok) throw new Error("expected ok");
    expect(await startAgencyRerun(a.id, p.id, kick)).toMatchObject({ ok: false, reason: "not_newest" });
    // The child finishes; 7+ days later the child (the newest) can be re-run, parented to it.
    await db.update(schema.reports).set({ status: "complete", completedAt: new Date(Date.now() - 8 * DAY) }).where(eq(schema.reports.id, first.childId));
    const second = await startAgencyRerun(a.id, first.childId, kick);
    if (!second.ok) throw new Error("expected ok");
    expect((await get(second.childId)).parentReportId).toBe(first.childId);
    expect(await startAgencyRerun(a.id, p.id, kick)).toMatchObject({ ok: false, reason: "not_newest" });
    expect(await credits(a.id)).toEqual({ snapshot: 1, pro: 0 });
  });

  it("parallel clicks: one child, one credit", async () => {
    const a = await agency(5, 0);
    const p = await report(a.id);
    const rs = await Promise.all([startAgencyRerun(a.id, p.id, kick), startAgencyRerun(a.id, p.id, kick), startAgencyRerun(a.id, p.id, kick)]);
    expect(rs.filter((r) => r.ok && !r.resumed)).toHaveLength(1);
    expect((await credits(a.id)).snapshot).toBe(4);
  });

  it("no credit, no child; another agency's report is not found; too early is refused", async () => {
    const a = await agency(0, 0);
    const p = await report(a.id);
    expect(await startAgencyRerun(a.id, p.id, kick)).toMatchObject({ ok: false, reason: "credits" });
    expect((await db.select().from(schema.reports).where(eq(schema.reports.parentReportId, p.id))).length).toBe(0);
    const b = await agency(1, 1);
    expect(await startAgencyRerun(b.id, p.id, kick)).toMatchObject({ ok: false, reason: "not_found" });
    const fresh = await report(b.id, { completedAt: new Date() });
    expect(await startAgencyRerun(b.id, fresh.id, kick)).toMatchObject({ ok: false, reason: "too_early" });
    expect(await credits(b.id)).toEqual({ snapshot: 1, pro: 1 });
  });

  it("a failed child returns its credit exactly once and frees the report for another re-run", async () => {
    const a = await agency(1, 0);
    const p = await report(a.id);
    const res = await startAgencyRerun(a.id, p.id, kick);
    if (!res.ok) throw new Error("expected ok");
    expect((await credits(a.id)).snapshot).toBe(0);
    expect(await returnFailedRerunCredits(a.id)).toBe(0); // still running: nothing to return
    await db.update(schema.reports).set({ status: "failed" }).where(eq(schema.reports.id, res.childId));
    const [x, y] = await Promise.all([returnFailedRerunCredits(a.id), returnFailedRerunCredits(a.id)]);
    expect(x + y).toBe(1);
    expect(await returnFailedRerunCredits(a.id)).toBe(0);
    expect((await credits(a.id)).snapshot).toBe(1);
    expect((await get(res.childId)).source).toBe("rerun_failed");
    const again = await startAgencyRerun(a.id, p.id, kick);
    expect(again.ok).toBe(true);
    expect((await credits(a.id)).snapshot).toBe(0);
  });

  it("a child stuck running after its last attempt is marked failed and its credit returned; a live one is left alone", async () => {
    const a = await agency(0, 2);
    const p = await report(a.id, { kind: "pro" });
    const res = await startAgencyRerun(a.id, p.id, kick);
    if (!res.ok) throw new Error("expected ok");
    expect((await credits(a.id)).pro).toBe(1);
    // 4th attempt still holds its lock: it may still finish.
    await db.update(schema.reports).set({ status: "running_engines", attempts: 4, lockedUntil: new Date(Date.now() + 60e3) }).where(eq(schema.reports.id, res.childId));
    expect(await returnFailedRerunCredits(a.id)).toBe(0);
    // 3 attempts and no lock: the runner will still retry it.
    await db.update(schema.reports).set({ attempts: 3, lockedUntil: null }).where(eq(schema.reports.id, res.childId));
    expect(await returnFailedRerunCredits(a.id)).toBe(0);
    // 4th attempt killed by the function timeout: lock expired, never marked failed, never retried.
    await db.update(schema.reports).set({ attempts: 4, lockedUntil: new Date(Date.now() - 60e3) }).where(eq(schema.reports.id, res.childId));
    expect(await returnFailedRerunCredits(a.id)).toBe(1);
    expect(await returnFailedRerunCredits(a.id)).toBe(0);
    expect((await credits(a.id)).pro).toBe(2);
    const c = await get(res.childId);
    expect(c).toMatchObject({ status: "failed", source: "rerun_failed", lockedUntil: null });
    expect(c.error).toMatch(/credit was returned/);
    expect((await startAgencyRerun(a.id, p.id, kick)).ok).toBe(true); // the parent can be re-run again
  });

  it("a child left in draft for 15+ minutes is marked failed and refunded; a fresh draft is resumed instead", async () => {
    const a = await agency(1, 0);
    const p = await report(a.id);
    // Simulate a crash between the INSERT (credit spent) and queuing: a draft child with no prompts.
    await db.update(schema.agencies).set({ creditsSnapshot: 0 }).where(eq(schema.agencies.id, a.id));
    const [draft] = await db
      .insert(schema.reports)
      .values({ kind: "snapshot", domain: p.domain, accessToken: `d-${Math.random()}`, status: "draft", source: "rerun", agencyId: a.id, parentReportId: p.id, config: { agencyRerun: { credit: "snapshot", returned: false } } })
      .returning();
    // Fresh: the next click finishes it, spending nothing more.
    const resumed = await startAgencyRerun(a.id, p.id, kick);
    expect(resumed).toMatchObject({ ok: true, childId: draft.id, resumed: true });
    expect((await get(draft.id)).status).toBe("queued");
    expect((await credits(a.id)).snapshot).toBe(0);

    // Old draft: nothing will ever resume it from the dashboard (the parent has a child), so it is failed and refunded.
    await db.update(schema.reports).set({ status: "draft", createdAt: new Date(Date.now() - 16 * 60e3) }).where(eq(schema.reports.id, draft.id));
    expect(await returnFailedRerunCredits(a.id)).toBe(1);
    expect((await credits(a.id)).snapshot).toBe(1);
    expect(await get(draft.id)).toMatchObject({ status: "failed", source: "rerun_failed" });
    // A completed child is never touched, however old.
    const ok = await startAgencyRerun(a.id, p.id, kick);
    if (!ok.ok) throw new Error("expected ok");
    await db.update(schema.reports).set({ status: "complete", attempts: 9, createdAt: new Date(Date.now() - 30 * DAY) }).where(eq(schema.reports.id, ok.childId));
    expect(await returnFailedRerunCredits(a.id)).toBe(0);
  });

  it("never touches non-agency reports or another agency's credits", async () => {
    const a = await agency(1, 0);
    const p = await report(null);
    expect(await startAgencyRerun(a.id, p.id, kick)).toMatchObject({ ok: false, reason: "not_found" });
  });
});

describe("trendOf", () => {
  const run = (k: number, n: number) => ({
    metrics: { prompts: Array.from({ length: 10 }, (_, i) => ({ text: `q${i}`, perEngine: { chatgpt: { mentioned: i < k ? n : 0, total: n } } })) },
  });
  it("reads like the report's verdict", () => {
    expect(trendOf(run(2, 3), run(8, 3))?.line).toBe("Mentioned 20% → 80% · clear gain");
    expect(trendOf(run(8, 3), run(2, 3))?.line).toBe("Mentioned 80% → 20% · clear drop");
    expect(trendOf(run(3, 3), run(4, 3))?.line).toBe("Mentioned 30% → 40% · no clear change");
    expect(trendOf({ metrics: {} }, run(1, 1))).toBeNull();
  });
});
