import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/**
 * Brute-force brake for /admin sign-in that can't be used to lock the owner out.
 *
 * - Only wrong passwords count. Each attempt first reserves a slot in its IP's failure counter atomically (so a burst of
 *   parallel requests can't all slip past the check), and a correct password gives the slot back.
 * - Per IP (or IPv6 /64): after 10 wrong passwords in an hour, that IP is refused, even with the right password.
 * - Overall: after 50 wrong passwords in an hour from anywhere, only IPs with no wrong password this hour can still sign
 *   in. Attackers' IPs all have failures, so their eventual right guess is refused; the owner on a clean IP is not.
 */
export const ADMIN_LOGIN = { ipFailures: 10, allFailures: 50, windowMs: 36e5 } as const;

const R = schema.rateLimits;
const ALL = "admin-login:fail:all";
const ipKey = (ip: string) => `admin-login:fail:ip:${ip}`;

/** Atomically add 1 to a fixed-window counter and return the new count. */
async function bump(key: string, windowMs: number): Promise<number> {
  const db = await getDb();
  const now = new Date();
  const stale = new Date(now.getTime() - windowMs);
  const [row] = await db
    .insert(R)
    .values({ key, count: 1, windowStart: now })
    .onConflictDoUpdate({
      target: R.key,
      set: {
        count: sql`case when ${R.windowStart} < ${stale} then 1 else ${R.count} + 1 end`,
        windowStart: sql`case when ${R.windowStart} < ${stale} then ${now} else ${R.windowStart} end`,
      },
    })
    .returning({ count: R.count });
  return row?.count ?? 1;
}

/** Current count of a fixed-window counter (0 once the window has passed). */
async function peek(key: string, windowMs: number): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ count: R.count })
    .from(R)
    .where(and(eq(R.key, key), gte(R.windowStart, new Date(Date.now() - windowMs))));
  return row?.count ?? 0;
}

async function giveBack(key: string) {
  const db = await getDb();
  await db.update(R).set({ count: sql`greatest(${R.count} - 1, 0)` }).where(eq(R.key, key));
}

export type AdminLoginResult = "ok" | "wrong" | "limit";

/** Decide a sign-in attempt. `passwordOk` comes from the constant-time check (adminPasswordOk). */
export async function adminLoginAttempt(ip: string, passwordOk: boolean): Promise<AdminLoginResult> {
  const { ipFailures, allFailures, windowMs } = ADMIN_LOGIN;
  const n = await bump(ipKey(ip), windowMs); // reserve: counts as a failure unless the password is right
  const earlierFailures = n - 1;
  if (earlierFailures >= ipFailures) return "limit";
  if (!passwordOk) {
    await bump(ALL, windowMs);
    return "wrong";
  }
  await giveBack(ipKey(ip));
  if (earlierFailures > 0 && (await peek(ALL, windowMs)) >= allFailures) return "limit";
  return "ok";
}
