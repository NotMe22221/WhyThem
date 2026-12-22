import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, tokenOk } from "@/lib/reports";
import { TIERS } from "@/lib/pipeline/presets";

/** What a Snapshot buyer already paid counts toward the Pro Report. */
export const UPGRADE_CREDIT_CENTS = TIERS.snapshot.priceCents;

/** A paid, completed Snapshot (not agency) that hasn't been upgraded yet. Returns it, or null. */
export async function upgradableSnapshot(id: string | null | undefined, token: string | null | undefined) {
  if (!id || !token) return null;
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, token) || r.kind !== "snapshot" || r.status !== "complete" || r.agencyId || !r.orderId) return null;
  const db = await getDb();
  const [o] = await db.select({ status: schema.orders.status }).from(schema.orders).where(eq(schema.orders.id, r.orderId));
  if (!o || !["paid", "dev_unpaid"].includes(o.status)) return null;
  const [done] = await db
    .select({ id: schema.reports.id })
    .from(schema.reports)
    .where(
      and(
        eq(schema.reports.parentReportId, r.id),
        eq(schema.reports.source, "upgrade"),
        inArray(schema.reports.status, ["queued", "site_analysis", "prompting", "running_engines", "extracting", "scoring", "recommending", "complete"]),
      ),
    )
    .limit(1);
  return done ? null : r;
}
