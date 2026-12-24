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
