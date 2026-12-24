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
const sent = vi.hoisted(() => [] as { to: string; items: { domain: string; url: string }[] }[]);
vi.mock("@/lib/email", () => ({
  sendReportLinks: vi.fn(async (to: string, items: { domain: string; url: string }[]) => {
    if (!items.length) return false;
    sent.push({ to, items });
    return true;
  }),
}));

import { getDb, schema } from "@/lib/db";
import { emailReportLinks } from "@/lib/reports";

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

  it("sends nothing when the address only has agency reports", async () => {
    await report({ domain: "only-agency.example", email: "only@client.com", agencyId: crypto.randomUUID() });
    sent.length = 0;
    await emailReportLinks("only@client.com");
    expect(sent).toHaveLength(0);
  });
});

