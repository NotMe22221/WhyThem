import "server-only";
import { and, desc, eq, gt, gte, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, schema } from "@/lib/db";

/*
 * The "real activity" line under the home hero and on /pricing. Counts straight from the database (cached a few
 * minutes), never padded or rounded up, with no names or locations. Each part hides when its number is too small to
 * mean anything. Our own, test, diagnostic and agency activity never counts.
 */

export const ACTIVITY = {
  /** Show the free-check count only from this many checks in 24 hours. */
  MIN_CHECKS: 5,
  /** Show "last report bought" only when the last real purchase is this recent. */
  LAST_BOUGHT_HOURS: 72,
};

/** Report sources that aren't a visitor running a check: ours (admin, outreach, sample, smoke tests), agencies, leaderboards. */
export const NOT_VISITOR_SOURCES = ["admin", "agency", "agency_trial", "leaderboard", "outreach", "sample", "smoke", "diagnostic", "test"];

const H = 3600e3;

/** The two lines, or null for a part that shouldn't show. Pure. */
export function activityLines(a: { checks24h: number; lastPaidAt: number | null }, now: number) {
  const checks = a.checks24h >= ACTIVITY.MIN_CHECKS ? `${a.checks24h} free checks run in the last 24 hours` : null;
  let lastBought: string | null = null;
  if (a.lastPaidAt != null && a.lastPaidAt <= now + 60_000 && now - a.lastPaidAt < ACTIVITY.LAST_BOUGHT_HOURS * H) {
    const h = Math.floor(Math.max(0, now - a.lastPaidAt) / H);
    lastBought = h < 1 ? "Last report bought less than an hour ago" : `Last report bought ${h} ${h === 1 ? "hour" : "hours"} ago`;
  }
  return { checks, lastBought };
}

/** SQL: an email (or none) that isn't ours or a diagnostic address. */
const notOurs = (email: ReturnType<typeof sql>) => sql`(${email} is null or (lower(${email}) not like '%@whythem.dev' and lower(${email}) not like 'diagnostic@%'))`;

/** Real numbers: visitors' finished free checks in the last 24 hours, and when the last real report was bought. */
export async function activityCounts(now: number) {
  const db = await getDb();
  const R = schema.reports;
  const O = schema.orders;
  const [checks] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(R)
    .where(
      and(
        eq(R.kind, "teaser"),
        eq(R.status, "complete"),
        eq(R.demo, false),
        isNull(R.agencyId),
        isNull(R.whiteLabel),
        gte(R.createdAt, new Date(now - 24 * H)),
        or(isNull(R.source), notInArray(R.source, NOT_VISITOR_SOURCES)),
        notOurs(sql`${R.email}`),
      ),
    );
  // A real purchase of a report: live mode, money taken and kept (refunded, disputed and test orders never count), not
  // an agency pack or a re-run, not one of ours.
  const [last] = await db
    .select({ paidAt: O.paidAt })
    .from(O)
    .where(
      and(
        inArray(O.status, ["paid", "partially_refunded"]),
        eq(O.livemode, true),
        gt(O.amountCents, 0),
        inArray(O.tier, ["snapshot", "pro", "dfy", "upgrade"]),
        isNull(O.agencyId),
        sql`${O.paidAt} is not null`,
        notOurs(sql`${O.metadata}->>'email'`),
      ),
    )
    .orderBy(desc(O.paidAt))
    .limit(1);
  return { checks24h: checks?.n ?? 0, lastPaidAt: last?.paidAt ? new Date(last.paidAt).getTime() : null };
}

/** The lines to show, cached for a few minutes (a stale count is minutes old at most). */
export async function getActivity(): Promise<{ checks: string | null; lastBought: string | null }> {
  "use cache";
  cacheLife("minutes");
  cacheTag("activity");
  try {
    const now = Date.now();
    return activityLines(await activityCounts(now), now);
  } catch (e) {
    console.error("[activity]", e);
    return { checks: null, lastBought: null };
  }
}
