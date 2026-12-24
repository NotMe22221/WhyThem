import journal from "../../drizzle/meta/_journal.json";

/** Timestamp of the newest migration shipped with this build (drizzle records it as created_at). */
export const LATEST_MIGRATION_MS = Math.max(0, ...journal.entries.map((e) => e.when));

/**
 * Same rule drizzle's migrator uses: a migration is pending when the newest one recorded in the
 * database is older than it. `null` means the table doesn't exist or is empty.
 */
export function migrationPending(lastAppliedCreatedAt: string | number | bigint | null | undefined, latest = LATEST_MIGRATION_MS) {
  if (lastAppliedCreatedAt == null) return true;
  return Number(lastAppliedCreatedAt) < latest;
}
