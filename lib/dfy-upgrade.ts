import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, tokenOk } from "@/lib/reports";
import { TIERS } from "@/lib/pipeline/presets";
import { MIN_UPGRADE_CENTS } from "@/lib/upgrade";

/**
 * Pro Report -> Done-for-you upgrade. A Pro buyer who wants us to do the work pays the live Done-for-you price minus
 * what they already paid for the Pro Report, and we work from that report: no new run, no second report.
 *
 * Checkout URL (the report and plan pages link to it): /checkout?tier=dfy&dfyFor=<reportId>&dt=<owner token>
 */

/** Order statuses where a Pro payment counts toward the upgrade (dev_unpaid: local runs without Stripe). */
const PRO_PAID = ["paid", "partially_refunded", "dev_unpaid"] as const;
/** A Done-for-you order in one of these states already covers the report: never sell it twice. */
const DFY_TAKEN = ["paid", "partially_refunded", "processing", "disputed", "dev_unpaid"] as const;

type OrderMoney = { tier: string; amountCents: number; refundedCents: number; addons?: string[] | null; metadata?: unknown };

/**
 * What the buyer paid toward the Pro Report itself: the order's amount minus refunds and minus the re-run add-on
 * (not part of the report price). A Snapshot -> Pro upgrade order also carries the Snapshot payment it credited.
 */
export function paidTowardProCents(o: OrderMoney) {
  const rerun = (o.addons ?? []).includes("rerun") ? TIERS.rerun.priceCents : 0;
  const credited = o.tier === "upgrade" ? Math.max(0, Number((o.metadata as { creditCents?: unknown } | null)?.creditCents) || 0) : 0;
  return Math.max(0, o.amountCents - o.refundedCents - rerun + credited);
}

/** The price of the upgrade: Done-for-you minus the Pro payment, never below MIN_UPGRADE_CENTS (Stripe can't take $0). */
export function dfyUpgradePriceCents(dfyCents: number, paidCents: number) {
  return Math.max(MIN_UPGRADE_CENTS, dfyCents - Math.max(0, paidCents));
}

export type DfyUpgradeBlock = "not_found" | "not_pro" | "not_ready" | "agency" | "not_paid" | "already_dfy";

type ReportLike = { kind: string; status: string; agencyId: string | null; whiteLabel: unknown; orderId: string | null };

/** Pure eligibility rules: a paid, complete, non-agency Pro report with no Done-for-you order yet. */
export function dfyUpgradeBlock(r: ReportLike | null, proOrder: { tier: string; status: string } | null, hasDfy: boolean): DfyUpgradeBlock | null {
  if (!r) return "not_found";
  if (r.agencyId || r.whiteLabel) return "agency";
  if (r.kind !== "pro") return "not_pro";
  if (r.status !== "complete") return "not_ready";
  if (!r.orderId || !proOrder) return "not_paid";
  if (proOrder.tier === "dfy" || hasDfy) return "already_dfy";
  if (proOrder.tier !== "pro" && proOrder.tier !== "upgrade") return "not_pro";
  if (!(PRO_PAID as readonly string[]).includes(proOrder.status)) return "not_paid";
  return null;
}

export type DfyUpgrade = {
  report: NonNullable<Awaited<ReturnType<typeof getReport>>>;
  proOrderId: string;
  /** What was paid toward the Pro Report (credited). */
  paidCents: number;
};

/**
 * The report this upgrade is for, if the owner token matches and it's eligible. Returns the report and its Pro
 * payment, or the reason it can't be upgraded.
 */
export async function dfyUpgradeFor(id: string | null | undefined, token: string | null | undefined): Promise<DfyUpgrade | { blocked: DfyUpgradeBlock }> {
  if (!id || !token) return { blocked: "not_found" };
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, token)) return { blocked: "not_found" };
  const db = await getDb();
  const O = schema.orders;
  const [proOrder] = r.orderId ? await db.select().from(O).where(eq(O.id, r.orderId)) : [];
  // Any Done-for-you order already taken for this report or for the same Pro payment (a re-run shares it).
  const taken = proOrder
    ? await db
        .select({ id: O.id })
        .from(O)
        .where(and(eq(O.tier, "dfy"), inArray(O.status, [...DFY_TAKEN]), or(eq(O.reportId, r.id), sql`${O.metadata}->>'proOrderId' = ${proOrder.id}`)))
        .limit(1)
    : [];
  const blocked = dfyUpgradeBlock(r, proOrder ?? null, taken.length > 0);
  if (blocked) return { blocked };
  return { report: r, proOrderId: proOrder!.id, paidCents: paidTowardProCents(proOrder!) };
}

export const isDfyUpgrade = (x: DfyUpgrade | { blocked: DfyUpgradeBlock }): x is DfyUpgrade => !("blocked" in x);

/** What to tell an owner whose report can't be upgraded (null: just show the normal Done-for-you checkout). */
export function dfyBlockMessage(b: DfyUpgradeBlock): string | null {
  switch (b) {
    case "already_dfy":
      return "You already have a Done-for-you order for this report. We deliver within 7 days of purchase; reply to your order email with any questions.";
    case "not_ready":
      return "Your Pro Report is still being built. Once it's ready, the upgrade to Done-for-you opens from the report, with your Pro payment counted.";
    default:
      return null;
  }
}
