/**
 * Pro fix kit retries against a real (embedded) Postgres: exhausted rows never starve newer pending kits, and after the
 * last failed retry the report stops promising the kit and the owner gets the step to queue it again.
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-fixkit-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  return d;
});

const mocks = vi.hoisted(() => ({ alerts: [] as { subject: string; body: string }[], kit: { faq: [] } as unknown, writes: [] as string[] }));
vi.mock("@/lib/email", () => ({
  sendAdminAlert: vi.fn(async (subject: string, body: string) => void mocks.alerts.push({ subject, body })),
  sendReportReady: vi.fn(async () => {}),
}));
vi.mock("@/lib/pipeline/writer", () => ({
  writeFixKit: vi.fn(async (o: { reportId: string }) => {
    mocks.writes.push(o.reportId);
    return mocks.kit;
  }),
  factAudit: vi.fn(),
  writeSummary: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { fixkitFailedAlert, retryPendingFixKits } from "@/lib/pipeline/runner";
import { FIXKIT_MAX_RETRIES } from "@/lib/pipeline/presets";

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
let n = 0;
const R = schema.reports;
const day = 24 * 3600_000;

const baseMetrics = { brands: [], prompts: [], outreach: [], factErrors: [] };
async function pending(domain: string, attempts: number, completedAt: Date) {
  const [r] = await db
    .insert(R)
    .values({ kind: "pro", domain, status: "complete", accessToken: `t${n++}`, completedAt, metrics: { ...baseMetrics, fixkitPending: true, fixkitAttempts: attempts } })
    .returning();
  return r;
}
const row = async (id: string) => (await db.select().from(R).where(eq(R.id, id)))[0];

beforeAll(async () => {
  db = await getDb();
  await db.insert(schema.brands).values({ domain: "fresh.com", profile: { brandName: "Fresh" } });
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-fixkit-")) fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  mocks.alerts.length = 0;
  mocks.writes.length = 0;
  mocks.kit = { faq: [] };
  await db.delete(R);
});

describe("retryPendingFixKits", () => {
  it("skips exhausted rows in the query, so 21 of them never hide a newer pending kit", async () => {
    const now = new Date();
    for (let i = 0; i < 21; i++) await pending(`old${i}.com`, FIXKIT_MAX_RETRIES, new Date(now.getTime() - 3 * day + i * 1000));
    const due = await pending("fresh.com", 0, new Date(now.getTime() - 60 * 60_000));
    expect(await retryPendingFixKits(2, now)).toBe(1);
    expect(mocks.writes).toEqual([due.id]);
    const r = await row(due.id);
    expect(r.fixkit).toEqual({ faq: [] });
    expect((r.metrics as Record<string, unknown>).fixkitPending).toBeUndefined();
    expect(mocks.alerts).toEqual([]);
  });

  it("after the last failed retry: pending cleared, fixkitFailed set, owner alerted with the requeue step", async () => {
    mocks.kit = null;
    const now = new Date();
    const r0 = await pending("fresh.com", FIXKIT_MAX_RETRIES - 1, new Date(now.getTime() - day));
    expect(await retryPendingFixKits(2, now)).toBe(1);
    const m = (await row(r0.id)).metrics as Record<string, unknown>;
    expect(m.fixkitPending).toBeUndefined();
    expect(m.fixkitFailed).toBe(true);
    expect(m.fixkitAttempts).toBe(FIXKIT_MAX_RETRIES);
    expect(mocks.alerts).toHaveLength(1);
    expect(mocks.alerts[0].body).toContain(`where id = '${r0.id}'`);
    // Not picked up again.
    expect(await retryPendingFixKits(2, new Date(now.getTime() + day))).toBe(0);

    // The alert's requeue statement works: the next run retries it and writes the kit.
    const sql = /update reports set [^\n]+;/.exec(mocks.alerts[0].body)![0];
    await db.execute(sql);
    mocks.kit = { faq: [{ q: "q", a: "a" }] };
    expect(await retryPendingFixKits(2, new Date(now.getTime() + day))).toBe(1);
    const done = await row(r0.id);
    expect(done.fixkit).toEqual({ faq: [{ q: "q", a: "a" }] });
    expect((done.metrics as Record<string, unknown>).fixkitFailed).toBeUndefined();
  });

  it("an earlier failed retry keeps the report pending (no alert yet)", async () => {
    mocks.kit = null;
    const now = new Date();
    const r0 = await pending("fresh.com", 0, new Date(now.getTime() - 30 * 60_000));
    expect(await retryPendingFixKits(2, now)).toBe(1);
    const m = (await row(r0.id)).metrics as Record<string, unknown>;
    expect(m.fixkitPending).toBe(true);
    expect(m.fixkitAttempts).toBe(1);
    expect(mocks.alerts).toEqual([]);
  });

  it("the alert names the report, says it's paid, and how to queue it again", () => {
    const body = fixkitFailedAlert({ id: "abc", kind: "pro", domain: "acme.com", orderId: "o1" }, 3);
    expect(body).toContain("pro (PAID) report for acme.com");
    expect(body).toContain(`'{"fixkitPending": true, "fixkitAttempts": 0}'`);
    expect(body).toContain("where id = 'abc' and fixkit is null;");
  });
});
