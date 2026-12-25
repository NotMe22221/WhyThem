/**
 * The real-activity line: thresholds (hidden below 5 checks, "last report bought" only within 72 hours) and the
 * exclusions (our own, diagnostic, demo, agency, white-label and outreach checks; test-mode, refunded, agency and
 * our own orders), against a real embedded Postgres (PGlite).
 */
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-activity-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  return d;
});
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));

import { getDb, schema } from "@/lib/db";
import { ACTIVITY, activityCounts, activityLines } from "@/lib/activity";

type DB = Awaited<ReturnType<typeof getDb>>;
let db: DB;
let n = 1;
const uid = () => `${Date.now().toString(36)}${(n++).toString(36)}`;
const H = 3600e3;

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => {
  if (path.basename(dir).startsWith("wt-activity-")) fs.rmSync(dir, { recursive: true, force: true });
});

describe("activityLines (pure)", () => {
  const now = Date.parse("2026-12-29T12:00:00Z");
  it("hides the check count below the threshold and never rounds it", () => {
    expect(activityLines({ checks24h: 0, lastPaidAt: null }, now)).toEqual({ checks: null, lastBought: null });
    expect(activityLines({ checks24h: ACTIVITY.MIN_CHECKS - 1, lastPaidAt: null }, now).checks).toBeNull();
    expect(activityLines({ checks24h: 5, lastPaidAt: null }, now).checks).toBe("5 free checks run in the last 24 hours");
    expect(activityLines({ checks24h: 137, lastPaidAt: null }, now).checks).toBe("137 free checks run in the last 24 hours");
  });
  it("says when the last report was bought, only within 72 hours, in whole hours", () => {
    expect(activityLines({ checks24h: 0, lastPaidAt: now - 10 * 60e3 }, now).lastBought).toBe("Last report bought less than an hour ago");
    expect(activityLines({ checks24h: 0, lastPaidAt: now - 1.5 * H }, now).lastBought).toBe("Last report bought 1 hour ago");
    expect(activityLines({ checks24h: 0, lastPaidAt: now - 71.9 * H }, now).lastBought).toBe("Last report bought 71 hours ago");
    expect(activityLines({ checks24h: 0, lastPaidAt: now - 72 * H }, now).lastBought).toBeNull();
    // A timestamp from the future (clock skew) is never shown as "less than an hour ago".
    expect(activityLines({ checks24h: 0, lastPaidAt: now + 2 * H }, now).lastBought).toBeNull();
  });
});

describe("activityCounts (database)", () => {
  const teaser = (o: Partial<typeof schema.reports.$inferInsert> = {}) => ({
    kind: "teaser",
    domain: `site-${uid()}.com`,
    status: "complete",
    accessToken: `tok-${uid()}-long`,
    demo: false,
    ...o,
  });
  const order = (o: Partial<typeof schema.orders.$inferInsert> = {}) => ({
    tier: "pro",
    amountCents: 4900,
    status: "paid",
    livemode: true,
    paidAt: new Date(Date.now() - 2 * H),
    metadata: { email: `buyer-${uid()}@customer.io` },
    ...o,
  });

  it("counts only visitors' finished checks from the last 24 hours", async () => {
    const now = Date.now();
    await db.insert(schema.reports).values([
      teaser(),
      teaser({ source: "organic", email: "ann@acme.io" }),
      teaser({ source: "shared" }),
      // Not counted:
      teaser({ createdAt: new Date(now - 25 * H) }),
      teaser({ status: "failed" }),
      teaser({ status: "running_engines" }),
      teaser({ demo: true }),
      teaser({ email: "founder@whythem.dev" }),
      teaser({ email: "Diagnostic@acme.io" }),
      teaser({ source: "outreach" }),
      teaser({ source: "admin" }),
      teaser({ source: "agency_trial" }),
      teaser({ whiteLabel: { agencyName: "A" } }),
      { ...teaser(), kind: "pro" },
    ]);
    expect((await activityCounts(now)).checks24h).toBe(3);
  });

  it("the last bought report: live mode, money kept, a report (not a pack), not ours", async () => {
    const now = Date.now();
    expect((await activityCounts(now)).lastPaidAt).toBeNull();
    // None of these is a real customer buying a report.
    await db.insert(schema.orders).values([
      order({ livemode: false, paidAt: new Date(now - 10 * 60e3) }),
      order({ status: "refunded", paidAt: new Date(now - 10 * 60e3) }),
      order({ status: "disputed", paidAt: new Date(now - 10 * 60e3) }),
      order({ status: "dev_unpaid", paidAt: new Date(now - 10 * 60e3) }),
      order({ tier: "agency10", paidAt: new Date(now - 10 * 60e3) }),
      order({ tier: "rerun", paidAt: new Date(now - 10 * 60e3) }),
      order({ amountCents: 0, paidAt: new Date(now - 10 * 60e3) }),
      order({ metadata: { email: "me@whythem.dev" }, paidAt: new Date(now - 10 * 60e3) }),
      order({ metadata: { email: "diagnostic@x.io" }, paidAt: new Date(now - 10 * 60e3) }),
    ]);
    expect((await activityCounts(now)).lastPaidAt).toBeNull();
    const paidAt = new Date(now - 5 * H);
    await db.insert(schema.orders).values(order({ tier: "snapshot", paidAt }));
    const c = await activityCounts(now);
    expect(c.lastPaidAt).toBe(paidAt.getTime());
    expect(activityLines(c, now).lastBought).toBe("Last report bought 5 hours ago");
  });
});
