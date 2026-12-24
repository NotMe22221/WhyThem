import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// A throwaway embedded Postgres (PGlite), migrated like the real one.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wt-agency-auth-"));
process.env.PGLITE_DIR = dir;

type Mods = { db: Awaited<ReturnType<typeof import("@/lib/db").getDb>>; schema: typeof import("@/lib/db").schema; agenciesForEmail: typeof import("@/lib/agency-auth").agenciesForEmail };
let m: Mods;

beforeAll(async () => {
  const { getDb, schema } = await import("@/lib/db");
  const { agenciesForEmail } = await import("@/lib/agency-auth");
  m = { db: await getDb(), schema, agenciesForEmail };
}, 60_000);
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

async function customer(email: string) {
  const [c] = await m.db.insert(m.schema.customers).values({ email }).returning();
  return c.id;
}
async function agency(v: { customerId?: string | null; domain: string; contactEmail?: string; createdAt?: Date }) {
  const [a] = await m.db.insert(m.schema.agencies).values(v).returning();
  return a.id;
}

describe("agenciesForEmail", () => {
  it("signs the account's own customer in, case-insensitively", async () => {
    const id = await agency({ customerId: await customer("owner@own.com"), domain: "own.com", contactEmail: "owner@own.com" });
    expect(await m.agenciesForEmail(" Owner@Own.com ")).toEqual([id]);
  });

  it("never grants access through the editable contact email", async () => {
    await agency({ customerId: await customer("boss@shop.com"), domain: "shop.com", contactEmail: "sales-inbox@client.com" });
    expect(await m.agenciesForEmail("sales-inbox@client.com")).toEqual([]);
  });

  it("other agencies listing the victim as contact can't crowd out the victim's own agency", async () => {
    const victim = await agency({ customerId: await customer("victim@agency.com"), domain: "agency.com", createdAt: new Date("2026-12-20") });
    for (const n of [1, 2, 3, 4]) {
      await agency({ customerId: await customer(`attacker${n}@evil${n}.com`), domain: `evil${n}.com`, contactEmail: "victim@agency.com" });
    }
    expect(await m.agenciesForEmail("victim@agency.com")).toEqual([victim]);
  });

  it("lets someone who paid for a pack for that agency in (paid orders only), with the owned agency first", async () => {
    const colleague = await customer("colleague@team.com");
    const older = await agency({ customerId: await customer("lead@team.com"), domain: "team.com", createdAt: new Date("2026-01-01") });
    const own = await agency({ customerId: colleague, domain: "team-two.com", createdAt: new Date("2026-06-01") });
    const pending = await agency({ customerId: await customer("x@other.com"), domain: "other.com" });
    await m.db.insert(m.schema.orders).values([
      { customerId: colleague, agencyId: older, tier: "agency10", amountCents: 100, status: "paid" },
      { customerId: colleague, agencyId: pending, tier: "agency10", amountCents: 100, status: "pending" },
    ]);
    expect(await m.agenciesForEmail("colleague@team.com")).toEqual([own, older]);
  });
});

describe("agencyNameFromDomain", () => {
  it("turns a domain slug into a readable name", async () => {
    const { agencyNameFromDomain } = await import("@/lib/agency-auth");
    expect(agencyNameFromDomain("brightpixelseo.com")).toBe("Brightpixel SEO");
    expect(agencyNameFromDomain("north-star-digital.co.uk")).toBe("North Star Digital");
    expect(agencyNameFromDomain("www.acmemarketing.io")).toBe("Acme Marketing");
    expect(agencyNameFromDomain("bluefoxdigitalmedia.com")).toBe("Bluefox Digital Media");
    expect(agencyNameFromDomain("seo.com")).toBe("SEO");
    expect(agencyNameFromDomain("ogilvy.com")).toBe("Ogilvy");
    expect(agencyNameFromDomain("web.dev")).toBe("Web");
  });
});

describe("brand setup gate", () => {
  it("is open once the agency confirmed its branding, or already ran a report", async () => {
    const { brandSetupDone, markBrandConfirmed } = await import("@/lib/agency-auth");
    const fresh = await agency({ domain: "fresh-gate.com" });
    const other = await agency({ domain: "other-gate.com" });
    expect(await brandSetupDone(fresh)).toBe(false);
    await markBrandConfirmed(other); // another agency's confirmation doesn't count
    expect(await brandSetupDone(fresh)).toBe(false);
    await markBrandConfirmed(fresh);
    expect(await brandSetupDone(fresh)).toBe(true);
    const veteran = await agency({ domain: "veteran-gate.com" });
    await m.db.insert(m.schema.reports).values({ kind: "snapshot", domain: "client.com", accessToken: "tok-veteran", agencyId: veteran });
    expect(await brandSetupDone(veteran)).toBe(true);
  });
});
