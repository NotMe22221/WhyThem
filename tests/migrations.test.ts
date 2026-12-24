import { describe, expect, it } from "vitest";
import { LATEST_MIGRATION_MS, migrationPending } from "@/lib/db/migrations";

describe("migrationPending", () => {
  it("knows the newest migration in this build", () => {
    expect(LATEST_MIGRATION_MS).toBeGreaterThan(1_700_000_000_000);
  });
  it("skips the migrator when the database is up to date", () => {
    expect(migrationPending(String(LATEST_MIGRATION_MS))).toBe(false);
    expect(migrationPending(LATEST_MIGRATION_MS + 1)).toBe(false);
  });
  it("runs it when a migration is pending or the table is missing", () => {
    expect(migrationPending(String(LATEST_MIGRATION_MS - 1))).toBe(true);
    expect(migrationPending(null)).toBe(true);
    expect(migrationPending(undefined)).toBe(true);
  });
});

describe("0006_friend_referrals on PGlite", () => {
  it("applies on a fresh embedded database: customers.ref_code (unique) and referral_rewards (order_id unique, one reward per redeemed report)", async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle } = await import("drizzle-orm/pglite");
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    const path = await import("node:path");
    const client = new PGlite();
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    const cols = await client.query<{ column_name: string }>(`select column_name from information_schema.columns where table_name = 'referral_rewards' order by column_name`);
    expect(cols.rows.map((r) => r.column_name)).toEqual(["created_at", "grant_after", "id", "order_id", "redeemed_report_id", "referrer_customer_id", "status"]);
    await client.query(`insert into customers (email, ref_code) values ('a@x.com', 'abcdefgh')`);
    await expect(client.query(`insert into customers (email, ref_code) values ('b@x.com', 'abcdefgh')`)).rejects.toThrow();
    // Existing customers keep working without a code (nullable, many NULLs allowed under the unique constraint).
    await client.query(`insert into customers (email) values ('c@x.com'), ('d@x.com')`);
    const ref = await client.query<{ id: string }>(`select id from customers where email = 'a@x.com'`);
    const oid = "00000000-0000-4000-8000-000000000001";
    await client.query(`insert into referral_rewards (referrer_customer_id, order_id, grant_after) values ($1, $2, now())`, [ref.rows[0].id, oid]);
    await expect(client.query(`insert into referral_rewards (referrer_customer_id, order_id, grant_after) values ($1, $2, now())`, [ref.rows[0].id, oid])).rejects.toThrow();
    const st = await client.query<{ status: string }>(`select status from referral_rewards`);
    expect(st.rows[0].status).toBe("pending");
    // One reward per re-run child: a second reward can't be redeemed for the same report (unredeemed ones stay NULL).
    const child = "00000000-0000-4000-8000-0000000000c1";
    await client.query(`insert into referral_rewards (referrer_customer_id, order_id, grant_after) values ($1, $2, now())`, [ref.rows[0].id, "00000000-0000-4000-8000-000000000002"]);
    await client.query(`update referral_rewards set status = 'redeemed', redeemed_report_id = $1 where order_id = $2`, [child, oid]);
    await expect(
      client.query(`update referral_rewards set status = 'redeemed', redeemed_report_id = $1 where order_id = $2`, [child, "00000000-0000-4000-8000-000000000002"]),
    ).rejects.toThrow();
    await client.close();
  }, 60_000);
});
