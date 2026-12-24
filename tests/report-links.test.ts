/** The "email me my report links" lookup (/reports) against a real embedded Postgres. */
import fs from "node:fs";
import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-report-links-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  return d;
});
const sent = vi.hoisted(() => [] as { to: string; items: { domain: string; url: string; follows?: { date: Date; how: string } | null }[] }[]);
vi.mock("@/lib/email", () => ({
  sendReportLinks: vi.fn(async (to: string, items: { domain: string; url: string }[]) => {
    if (!items.length) return false;
    sent.push({ to, items });
    return true;
  }),
}));

import { getDb, schema } from "@/lib/db";
import { emailReportLinks, orderReportChains } from "@/lib/reports";

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;

beforeAll(async () => {
  db = await getDb();
}, 60_000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

async function report(v: Partial<typeof schema.reports.$inferInsert> & { domain: string; email: string }) {
  const accessToken = crypto.randomBytes(18).toString("base64url");
  await db.insert(schema.reports).values({ kind: "pro", status: "complete", completedAt: new Date(), accessToken, ...v });
  return accessToken;
}

describe("orderReportChains", () => {
  const d = (s: string) => new Date(`2026-${s}T12:00:00Z`);
  const row = (id: string, at: string, parent?: string, source?: string) => ({ id, completedAt: d(at), createdAt: d(at), parentReportId: parent ?? null, source: source ?? null });
  it("puts each chain in order (original, re-run, re-run), newest chain first", () => {
    const rows = [row("c2", "12-20", "c1", "rerun"), row("b", "12-18"), row("c1", "11-10", "a", "rerun"), row("a", "10-01"), row("up", "11-01", "s", "upgrade"), row("s", "10-20")];
    expect(orderReportChains(rows).map((r) => r.id)).toEqual(["a", "c1", "c2", "b", "s", "up"]);
  });
  it("a re-run whose original isn't in the list starts its own chain", () => {
    expect(orderReportChains([row("x", "12-01", "gone", "rerun"), row("y", "12-05")]).map((r) => r.id)).toEqual(["y", "x"]);
  });
});

describe("emailReportLinks", () => {
  it("sends the buyer's own reports but never agency (white-label) ones", async () => {
    const own = await report({ domain: "own.example", email: "Client@Acme.com" });
    const agencyTok = await report({ domain: "agency.example", email: "client@acme.com", agencyId: crypto.randomUUID(), source: "agency" });
    const wlTok = await report({ domain: "wl.example", email: "client@acme.com", whiteLabel: { agencyName: "Agency" } });
    sent.length = 0;
    await emailReportLinks("client@acme.com");
    expect(sent).toHaveLength(1);
    const body = JSON.stringify(sent[0].items);
    expect(sent[0].items.map((x) => x.domain)).toEqual(["own.example"]);
    expect(body).toContain(own);
    expect(body).not.toContain(agencyTok);
    expect(body).not.toContain(wlTok);
  });

  it("lists a re-run chain in order, each re-run marked with the report it follows", async () => {
    const R = schema.reports;
    const email = "chain@buyer.com";
    const [a] = await db.insert(R).values({ kind: "pro", status: "complete", domain: "chain.example", email, accessToken: "tok-a", completedAt: new Date("2026-10-01T12:00:00Z") }).returning();
    const [b] = await db
      .insert(R)
      .values({ kind: "pro", status: "complete", domain: "chain.example", email, accessToken: "tok-b", source: "rerun", parentReportId: a.id, completedAt: new Date("2026-11-15T12:00:00Z") })
      .returning();
    await db.insert(R).values({ kind: "pro", status: "complete", domain: "chain.example", email, accessToken: "tok-c", source: "rerun", parentReportId: b.id, completedAt: new Date("2026-12-20T12:00:00Z") });
    await db.insert(R).values({ kind: "snapshot", status: "complete", domain: "other.example", email, accessToken: "tok-o", completedAt: new Date("2026-12-01T12:00:00Z") });
    sent.length = 0;
    await emailReportLinks(email);
    const items = sent[0].items;
    expect(items.map((x) => x.url.split("?t=")[1])).toEqual(["tok-a", "tok-b", "tok-c", "tok-o"]);
    expect(items[0].follows).toBeNull();
    expect(items[1].follows).toEqual({ date: new Date("2026-10-01T12:00:00Z"), how: "rerun" });
    expect(items[2].follows).toEqual({ date: new Date("2026-11-15T12:00:00Z"), how: "rerun" });
  });

  it("sends nothing when the address only has agency reports", async () => {
    await report({ domain: "only-agency.example", email: "only@client.com", agencyId: crypto.randomUUID() });
    sent.length = 0;
    await emailReportLinks("only@client.com");
    expect(sent).toHaveLength(0);
  });
});

