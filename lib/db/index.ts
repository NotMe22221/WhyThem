import "server-only";
import path from "node:path";
import { env } from "@/lib/env";
import * as schema from "./schema";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { migrationPending } from "./migrations";

export type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS = path.join(process.cwd(), "drizzle");

declare global {
  var __whythemDb: Promise<DB> | undefined;
}

async function create(): Promise<DB> {
  if (env.DATABASE_URL) {
    const { neon } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-http");
    const { migrate } = await import("drizzle-orm/neon-http/migrator");
    const db = drizzle(neon(env.DATABASE_URL), { schema });
    // One round trip per cold start: compare the newest applied migration with the newest one in this
    // build, and only run the migrator (3+ sequential queries and file reads) when something is pending.
    if (await neonMigrationPending(db)) {
      // Idempotent: applies only migrations not yet recorded in drizzle.__drizzle_migrations.
      await migrate(db, { migrationsFolder: MIGRATIONS });
    }
    return db as unknown as DB;
  }
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is not set. Add a Neon Postgres database (Vercel → Storage → Neon) and redeploy.");
  }
  // Local / demo: embedded Postgres (PGlite) persisted on disk, migrated automatically.
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = path.resolve(env.PGLITE_DIR);
  (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return db as unknown as DB;
}

async function neonMigrationPending(db: { execute: (q: ReturnType<typeof sql>) => Promise<unknown> }) {
  try {
    const res = (await db.execute(sql`select created_at from drizzle.__drizzle_migrations order by created_at desc limit 1`)) as { rows?: { created_at: string | number }[] };
    return migrationPending(res.rows?.[0]?.created_at);
  } catch {
    return true; // no migrations table yet (fresh database)
  }
}

export function getDb(): Promise<DB> {
  if (!globalThis.__whythemDb) {
    globalThis.__whythemDb = create().catch((e) => {
      globalThis.__whythemDb = undefined; // don't cache a failed connection/migration; retry next request
      console.error("[db]", e);
      throw e;
    });
  }
  return globalThis.__whythemDb;
}

export { schema };
