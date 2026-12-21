import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

type Report = typeof schema.reports.$inferSelect;
const DAY = 864e5;
// RERUN_FROM_DAYS_OVERRIDE exists only for local testing; production uses 7.
export const RERUN_FROM_DAYS = process.env.NODE_ENV !== "production" && process.env.RERUN_FROM_DAYS_OVERRIDE ? Number(process.env.RERUN_FROM_DAYS_OVERRIDE) : 7;
export const RERUN_UNTIL_DAYS = 60;

export type RerunStatus =
  | { state: "none" } // not entitled (free check, agency report, or already a re-run)
  | { state: "used"; childId: string; childToken: string }
  | { state: "early"; availableFrom: Date }
  | { state: "expired" }
  | { state: "available"; until: Date };

/** Pro includes one re-run; Snapshot gets one with the $39 add-on. Usable from day 7 to day 60 after delivery. */
export async function rerunStatus(r: Report): Promise<RerunStatus> {
  if (r.status !== "complete" || r.source === "rerun" || r.agencyId || !["snapshot", "pro"].includes(r.kind)) return { state: "none" };
  const db = await getDb();
  let entitled = r.kind === "pro";
  if (!entitled && r.orderId) {
    const [o] = await db.select({ addons: schema.orders.addons }).from(schema.orders).where(eq(schema.orders.id, r.orderId));
    entitled = (o?.addons ?? []).includes("rerun");
  }
  if (!entitled) return { state: "none" };
  const [child] = await db
    .select({ id: schema.reports.id, token: schema.reports.accessToken })
    .from(schema.reports)
    .where(and(eq(schema.reports.parentReportId, r.id), eq(schema.reports.source, "rerun")))
    .limit(1);
  if (child) return { state: "used", childId: child.id, childToken: child.token };
  const done = new Date(r.completedAt ?? r.createdAt).getTime();
  const from = new Date(done + RERUN_FROM_DAYS * DAY);
  const until = new Date(done + RERUN_UNTIL_DAYS * DAY);
  if (Date.now() < from.getTime()) return { state: "early", availableFrom: from };
  if (Date.now() > until.getTime()) return { state: "expired" };
  return { state: "available", until };
}
