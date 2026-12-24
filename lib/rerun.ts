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

/** Pro includes one re-run; Snapshot gets one with the $39 add-on. Never for free checks, agency reports or re-runs. Pure. */
export function rerunEntitled(r: { kind: string; source?: string | null; agencyId?: string | null }, addons: readonly string[] | null | undefined): boolean {
  if (r.source === "rerun" || r.agencyId) return false;
  if (r.kind === "pro") return true;
  return r.kind === "snapshot" && (addons ?? []).includes("rerun");
}

/** The re-run window for a delivered report: day RERUN_FROM_DAYS to day RERUN_UNTIL_DAYS. Pure. */
export function rerunWindow(completedAt: Date | number) {
  const done = new Date(completedAt).getTime();
  return { from: new Date(done + RERUN_FROM_DAYS * DAY), until: new Date(done + RERUN_UNTIL_DAYS * DAY) };
}

async function orderAddons(orderId: string | null) {
  if (!orderId) return [];
  const db = await getDb();
  const [o] = await db.select({ addons: schema.orders.addons }).from(schema.orders).where(eq(schema.orders.id, orderId));
  return o?.addons ?? [];
}

/** Is this report entitled to a re-run (looks up the order's add-ons for a Snapshot)? */
export async function hasRerun(r: Pick<Report, "kind" | "source" | "agencyId" | "orderId">) {
  if (!rerunEntitled(r, ["rerun"])) return false; // cheap checks first (a Snapshot passes here only if it could have the add-on)
  return r.kind === "pro" || rerunEntitled(r, await orderAddons(r.orderId));
}

/** Pro includes one re-run; Snapshot gets one with the $39 add-on. Usable from day 7 to day 60 after delivery. */
export async function rerunStatus(r: Report): Promise<RerunStatus> {
  if (r.status !== "complete" || !["snapshot", "pro"].includes(r.kind) || !(await hasRerun(r))) return { state: "none" };
  const db = await getDb();
  const [child] = await db
    .select({ id: schema.reports.id, token: schema.reports.accessToken })
    .from(schema.reports)
    .where(and(eq(schema.reports.parentReportId, r.id), eq(schema.reports.source, "rerun")))
    .limit(1);
  if (child) return { state: "used", childId: child.id, childToken: child.token };
  const { from, until } = rerunWindow(r.completedAt ?? r.createdAt);
  if (Date.now() < from.getTime()) return { state: "early", availableFrom: from };
  if (Date.now() > until.getTime()) return { state: "expired" };
  return { state: "available", until };
}
