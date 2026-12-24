/**
 * Client-view tracking (lib/report-views.ts, app/v/[id]/route.ts) against a real embedded Postgres: bots and HEAD
 * probes don't count, the same visitor within 30 minutes counts once, a bad token records nothing, and the agency is
 * emailed once on the first view.
 */
import fs from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const dir = vi.hoisted(() => {
  const d = `${process.env.TMPDIR || "/tmp"}/wt-views-${process.pid}-${Date.now()}`;
  process.env.PGLITE_DIR = d;
  delete process.env.DATABASE_URL;
  return d;
});
const mocks = vi.hoisted(() => ({
  mails: [] as { to: string; subject: string; text: string }[],
  afters: [] as (() => unknown)[],
  session: { id: null as string | null },
  /** What sendMarketing returns (false: Resend error); `optedOut`, `postal` and `signing` mirror its preconditions. */
  mail: { ok: true, optedOut: false, postal: "1 Test St" as string | null, signing: true },
}));
vi.mock("@/lib/email", () => ({
  isOptedOut: vi.fn(async () => mocks.mail.optedOut),
  sendMarketing: vi.fn(async (to: string, subject: string, text: string) => {
    if (!mocks.mail.ok) return false;
    mocks.mails.push({ to, subject, text });
    return true;
  }),
}));
vi.mock("@/lib/session", () => ({ getAgencySession: vi.fn(async () => mocks.session.id), signingReady: () => mocks.mail.signing }));
vi.mock("@/lib/site", () => ({
  get POSTAL_ADDRESS() {
    return mocks.mail.postal;
  },
}));
vi.mock("next/server", () => ({ after: (fn: () => unknown) => void mocks.afters.push(fn) }));
vi.mock("@/lib/reports", async () => {
  const { getDb, schema } = await import("@/lib/db");
  const { eq } = await import("drizzle-orm");
  const { tokenOk } = await import("@/lib/access");
  return {
    tokenOk,
    rateLimit: vi.fn(async () => true),
    getReport: async (id: string) => {
      const db = await getDb();
      const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, id));
      return r ?? null;
    },
  };
});

import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import {
  BOT_UA,
  VIEW_EVENT,
  VIEW_NOTICE_EVENT,
  claimViewNotice,
  clientIp,
  isBotRequest,
  notifyAgencyOfView,
  recordView,
  viewLabel,
  viewStats,
  viewerHash,
  viewNoticeEmail,
} from "@/lib/report-views";
import { GET, HEAD } from "@/app/v/[id]/route";

type Db = Awaited<ReturnType<typeof getDb>>;
let db: Db;
let agencyId: string;
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15";

async function report(o: Partial<typeof schema.reports.$inferInsert> = {}) {
  const [r] = await db
    .insert(schema.reports)
    .values({ kind: "snapshot", domain: "client.example", accessToken: `own-${Math.random()}`, shareToken: `share-${Math.random()}`, status: "complete", agencyId, ...o })
    .returning();
  return r;
}

function req(id: string, s: string, o: { method?: string; ua?: string; ip?: string } = {}) {
  const url = new URL(`http://localhost:3000/v/${id}?s=${encodeURIComponent(s)}`);
  const headers = new Headers({ "user-agent": o.ua ?? BROWSER, "x-forwarded-for": o.ip ?? "203.0.113.7" });
  return Object.assign(new Request(url, { method: o.method ?? "GET", headers }), { nextUrl: url }) as unknown as Parameters<typeof GET>[0];
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) }) as Parameters<typeof GET>[1];
const views = async (id: string) =>
  (await db.select().from(schema.events).where(and(eq(schema.events.name, VIEW_EVENT), eq(schema.events.reportId, id)))).length;
const runAfters = async () => {
  for (const f of mocks.afters.splice(0)) await f();
};

beforeAll(async () => {
  db = await getDb();
  const [c] = await db.insert(schema.customers).values({ email: "owner@agency.example" }).returning();
  const [a] = await db.insert(schema.agencies).values({ customerId: c.id, agencyName: "Test Agency", contactEmail: "hello@agency.example" }).returning();
  agencyId = a.id;
}, 60_000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("bot filter", () => {
  it.each([
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "facebookexternalhit/1.1",
    "LinkedInBot/1.0",
    "WhatsApp/2.23",
    "TelegramBot (like TwitterBot)",
    "Mozilla/5.0 (compatible; Discordbot/2.0)",
    "curl/8.5.0",
    "python-requests/2.31",
    "Mozilla/5.0 HeadlessChrome/120.0",
    "Googlebot/2.1",
    "Microsoft Office/16.0 (Skype for Business)",
    "Microsoft Office Existence Discovery",
    "Mozilla/4.0 (compatible; ms-office; MSOffice 16)",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) BingPreview/1.0b",
    "Wget/1.21.4",
    "node-fetch/1.0 (+https://github.com/bitinn/node-fetch)",
    "axios/1.6.8",
    "Go-http-client/2.0",
    "Java/17.0.2",
    "okhttp/4.12.0",
    "Apache-HttpClient/4.5.14 (Java/17)",
    "Mozilla/5.0 (compatible; SecurityScanner/1.0)",
  ])("%s is a bot", (ua) => {
    expect(isBotRequest("GET", ua)).toBe(true);
    expect(BOT_UA.test(ua)).toBe(true);
  });
  it.each([
    BROWSER,
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  ])("%s is a person", (ua) => expect(isBotRequest("GET", ua)).toBe(false));
  it("counts real browsers, never HEAD or an empty user agent", () => {
    expect(isBotRequest("GET", BROWSER)).toBe(false);
    expect(isBotRequest("HEAD", BROWSER)).toBe(true);
    expect(isBotRequest("GET", "")).toBe(true);
    expect(isBotRequest("GET", null)).toBe(true);
  });
  it("hashes per report: same visitor equal, other reports unlinkable, no raw IP", () => {
    expect(viewerHash("r1", "1.2.3.4", "k")).toBe(viewerHash("r1", "1.2.3.4", "k"));
    expect(viewerHash("r1", "1.2.3.4", "k")).not.toBe(viewerHash("r2", "1.2.3.4", "k"));
    expect(viewerHash("r1", "1.2.3.4", "k")).not.toContain("1.2.3.4");
    expect(clientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" }))).toBe("9.9.9.9");
  });
});

describe("recordView", () => {
  it("dedupes the same visitor within 30 minutes, counts again after", async () => {
    const r = await report();
    const t0 = new Date("2026-12-27T10:00:00Z");
    expect(await recordView(r, { method: "GET", ua: BROWSER, ip: "1.1.1.1", now: t0 })).toEqual({ recorded: true, first: true });
    expect((await recordView(r, { method: "GET", ua: BROWSER, ip: "1.1.1.1", now: new Date(t0.getTime() + 29 * 60e3) })).recorded).toBe(false);
    expect((await recordView(r, { method: "GET", ua: BROWSER, ip: "2.2.2.2", now: new Date(t0.getTime() + 60e3) })).recorded).toBe(true);
    expect((await recordView(r, { method: "GET", ua: BROWSER, ip: "1.1.1.1", now: new Date(t0.getTime() + 31 * 60e3) })).first).toBe(false);
    expect(await views(r.id)).toBe(3);
    const st = (await viewStats([r.id])).get(r.id);
    expect(st?.n).toBe(3);
    expect(viewLabel(st, new Date("2026-12-28T00:00:00Z"))).toBe("Viewed 3× · last Dec 27");
    expect(viewLabel(undefined)).toBe("Not opened yet");
  });
  it("parallel requests from one visitor count once", async () => {
    const r = await report();
    const now = new Date("2026-12-28T10:00:00Z");
    const rs = await Promise.all(Array.from({ length: 5 }, () => recordView(r, { method: "GET", ua: BROWSER, ip: "4.4.4.4", now })));
    expect(rs.filter((x) => x.recorded)).toHaveLength(1);
    expect(await views(r.id)).toBe(1);
  });
  it("never counts non-agency reports or bots", async () => {
    const r = await report({ agencyId: null });
    expect((await recordView(r, { method: "GET", ua: BROWSER, ip: "1.1.1.1" })).reason).toBe("not_agency");
    const a = await report();
    expect((await recordView(a, { method: "GET", ua: "Slackbot", ip: "1.1.1.1" })).reason).toBe("bot");
    expect(await views(a.id)).toBe(0);
  });
});

describe("/v/<id>?s= route", () => {
  it("bad or missing token: 404 and nothing recorded", async () => {
    const r = await report();
    expect((await GET(req(r.id, "wrong"), ctx(r.id))).status).toBe(404);
    expect((await GET(req(r.id, r.accessToken), ctx(r.id))).status).toBe(404); // the owner token isn't a client link
    expect((await GET(req("not-a-uuid", "x"), ctx("not-a-uuid"))).status).toBe(404);
    expect(await views(r.id)).toBe(0);
  });
  it("Slackbot and HEAD redirect without a view; a browser records 1, a repeat none; first view emails the agency once", async () => {
    mocks.mails.length = 0;
    const r = await report({ metrics: { site: { brandName: "Client Co" } } });
    const slack = await GET(req(r.id, r.shareToken!, { ua: "Slackbot-LinkExpanding 1.0" }), ctx(r.id));
    expect(slack.status).toBe(302);
    expect(slack.headers.get("location")).toBe(`http://localhost:3000/r/${r.id}?s=${encodeURIComponent(r.shareToken!)}`);
    expect((await HEAD(req(r.id, r.shareToken!, { method: "HEAD" }), ctx(r.id))).status).toBe(302);
    expect(await views(r.id)).toBe(0);

    expect((await GET(req(r.id, r.shareToken!), ctx(r.id))).status).toBe(302);
    await runAfters();
    expect(await views(r.id)).toBe(1);
    expect(mocks.mails).toHaveLength(1);
    expect(mocks.mails[0].to).toBe("hello@agency.example");
    expect(mocks.mails[0].text).toMatch(/^client\.example \(Client Co\) opened your report \(Snapshot\) at /);

    await GET(req(r.id, r.shareToken!), ctx(r.id)); // same visitor, minutes later
    await GET(req(r.id, r.shareToken!, { ip: "198.51.100.9" }), ctx(r.id)); // a colleague
    await runAfters();
    expect(await views(r.id)).toBe(2);
    expect(mocks.mails).toHaveLength(1); // only the first view is emailed
  });
  it("quick checks redirect to /t; the agency's own clicks don't count", async () => {
    const r = await report({ kind: "teaser" });
    mocks.session.id = agencyId;
    const res = await GET(req(r.id, r.shareToken!), ctx(r.id));
    mocks.session.id = null;
    expect(res.headers.get("location")).toContain(`/t/${r.id}?s=`);
    expect(await views(r.id)).toBe(0);
  });
  it("notice copy", () => {
    const m = viewNoticeEmail({ domain: "acme.com", brand: "Acme Corp", kind: "pro", at: new Date("2026-12-27T14:05:00Z"), dashboardUrl: "https://x/agency" });
    expect(m.subject).toBe("acme.com opened your report");
    expect(m.text.split("\n")[0]).toBe("acme.com (Acme Corp) opened your report (Pro report) at Dec 27, 14:05 UTC.");
  });
});

describe("notice copy: brand that is just the domain's name", () => {
  it("doesn't repeat it", () => {
    const m = viewNoticeEmail({ domain: "acme-demo.io", brand: "Acme-demo", kind: "snapshot", at: new Date("2026-12-27T09:00:00Z"), dashboardUrl: "x" });
    expect(m.text.split("\n")[0]).toBe("acme-demo.io opened your report (Snapshot) at Dec 27, 09:00 UTC.");
  });
});

describe("first-view notice", () => {
  const notices = async (id: string) =>
    (await db.select().from(schema.events).where(and(eq(schema.events.name, VIEW_NOTICE_EVENT), eq(schema.events.reportId, id)))).length;
  const reset = () => {
    mocks.mails.length = 0;
    Object.assign(mocks.mail, { ok: true, optedOut: false, postal: "1 Test St", signing: true });
  };

  it("parallel claims: exactly one wins", async () => {
    const r = await report();
    const rs = await Promise.all(Array.from({ length: 5 }, () => claimViewNotice(r.id)));
    expect(rs.filter(Boolean)).toHaveLength(1);
    expect(await notices(r.id)).toBe(1);
  });

  it("parallel first views send one email", async () => {
    reset();
    const r = await report();
    const sent = await Promise.all(Array.from({ length: 4 }, () => notifyAgencyOfView(r)));
    expect(sent.filter(Boolean)).toHaveLength(1);
    expect(mocks.mails).toHaveLength(1);
  });

  it("doesn't use up the notice when the email can't go out; the next view sends it", async () => {
    reset();
    const r = await report();
    for (const blocked of [{ optedOut: true }, { postal: null }, { signing: false }, { ok: false }]) {
      Object.assign(mocks.mail, { ok: true, optedOut: false, postal: "1 Test St", signing: true }, blocked);
      expect(await notifyAgencyOfView(r)).toBe(false);
      expect(await notices(r.id)).toBe(0); // claim released (or never taken)
    }
    expect(mocks.mails).toHaveLength(0);
    reset();
    expect(await notifyAgencyOfView(r)).toBe(true);
    expect(await notifyAgencyOfView(r)).toBe(false);
    expect(mocks.mails).toHaveLength(1);
    expect(await notices(r.id)).toBe(1);
  });

  it("via the route: a failed send on the first view is retried on a later view", async () => {
    reset();
    const r = await report();
    mocks.mail.ok = false;
    await GET(req(r.id, r.shareToken!, { ip: "192.0.2.10" }), ctx(r.id));
    await runAfters();
    expect(mocks.mails).toHaveLength(0);
    mocks.mail.ok = true;
    await GET(req(r.id, r.shareToken!, { ip: "192.0.2.11" }), ctx(r.id));
    await runAfters();
    expect(await views(r.id)).toBe(2);
    expect(mocks.mails).toHaveLength(1);
  });
});
