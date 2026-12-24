import "server-only";
import { asc } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { stripeFeeEstimateCents } from "@/lib/costs";
import { disputeTakesMoney, isRevenueStatus, type DisputeMeta } from "@/lib/money";

/** CSV cell: quote everything that could break a row; neutralise spreadsheet formulas. */
export function csvCell(v: unknown) {
  if (v == null) return "";
  let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // plain numbers (incl. negative profit) stay numbers
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

type MoneyOrder = {
  status: string;
  livemode: boolean;
  amountCents: number;
  refundedCents: number;
  stripeFeeCents: number | null;
  metadata?: unknown;
};

/** Stripe's fee for an order: the real one when recorded, otherwise an estimate that is flagged (never silently $0). */
export function orderFee(o: MoneyOrder): { cents: number; estimated: boolean } {
  if (o.stripeFeeCents != null) return { cents: o.stripeFeeCents, estimated: false };
  if (!isRevenueStatus(o.status) || o.amountCents <= 0) return { cents: 0, estimated: false };
  return { cents: stripeFeeEstimateCents(o.amountCents), estimated: true };
}

/** Money a dispute currently holds back (0 once won), and Stripe's dispute fees (kept even when we win). */
export function orderDispute(o: MoneyOrder): { heldCents: number; feeCents: number } {
  const d = (o.metadata as { dispute?: DisputeMeta } | null | undefined)?.dispute;
  const open = o.status === "disputed" && (d ? disputeTakesMoney(d.status) : true);
  const kept = Math.max(0, o.amountCents - o.refundedCents);
  return { heldCents: open ? Math.min(kept, d?.amountCents ?? kept) : 0, feeCents: d?.feeCents ?? 0 };
}

/**
 * Live-mode profit, the Hackmas formula, shared by /admin, the judges' export and scripts/profit.ts:
 * revenue actually charged − refunds − money held by disputes − Stripe fees − dispute fees − direct costs − marketing.
 * Missing Stripe fees are estimated and counted in feesEstimated, so they can be checked instead of reading as $0.
 */
export function profitSummary(orders: MoneyOrder[], costs: { category: string; costUsd: string | number }[]) {
  const live = orders.filter((o) => o.livemode && isRevenueStatus(o.status));
  const gross = live.reduce((s, o) => s + o.amountCents, 0);
  const refunds = live.reduce((s, o) => s + o.refundedCents, 0);
  const disputed = live.reduce((s, o) => s + orderDispute(o).heldCents, 0);
  const disputeFees = live.reduce((s, o) => s + orderDispute(o).feeCents, 0);
  const feeRows = live.map(orderFee);
  const fees = feeRows.reduce((s, f) => s + f.cents, 0);
  const feesEstimated = feeRows.filter((f) => f.estimated).length;
  const cents = (cat: string) => Math.round(costs.filter((c) => c.category === cat).reduce((s, c) => s + Number(c.costUsd), 0) * 100);
  const direct = cents("direct_product");
  const marketing = cents("marketing");
  return {
    gross,
    refunds,
    disputed,
    fees,
    feesEstimated,
    disputeFees,
    direct,
    marketing,
    profit: gross - refunds - disputed - fees - disputeFees - direct - marketing,
    paidOrders: live.filter((o) => o.status === "paid").length,
  };
}

export async function exportData() {
  const db = await getDb();
  const orders = await db.select().from(schema.orders).orderBy(asc(schema.orders.createdAt));
  const costs = await db.select().from(schema.costLedger).orderBy(asc(schema.costLedger.createdAt));
  return { orders, costs };
}
