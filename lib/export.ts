import "server-only";
import { asc } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

/** CSV cell: quote everything that could break a row; neutralise spreadsheet formulas. */
export function csvCell(v: unknown) {
  if (v == null) return "";
  let s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  if (/^[=+\-@]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // plain numbers (incl. negative profit) stay numbers
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCsv = (head: string[], rows: unknown[][]) => [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n") + "\n";

/** Live-mode profit, the same formula as the admin dashboard and the Hackmas rules. */
export function profitSummary(
  orders: { status: string; livemode: boolean; amountCents: number; refundedCents: number; stripeFeeCents: number | null }[],
  costs: { category: string; costUsd: string | number }[],
) {
  const live = orders.filter((o) => o.livemode);
  const gross = live.filter((o) => o.status !== "pending" && o.status !== "dev_unpaid").reduce((s, o) => s + o.amountCents, 0);
  const refunds = live.reduce((s, o) => s + o.refundedCents, 0);
  const disputed = live.filter((o) => o.status === "disputed").reduce((s, o) => s + o.amountCents, 0);
  const fees = live.reduce((s, o) => s + (o.stripeFeeCents ?? 0), 0);
  const cents = (cat: string) => Math.round(costs.filter((c) => c.category === cat).reduce((s, c) => s + Number(c.costUsd), 0) * 100);
  const direct = cents("direct_product");
  const marketing = cents("marketing");
  return { gross, refunds, disputed, fees, direct, marketing, profit: gross - refunds - disputed - fees - direct - marketing, paidOrders: live.filter((o) => o.status === "paid").length };
}

export async function exportData() {
  const db = await getDb();
  const orders = await db.select().from(schema.orders).orderBy(asc(schema.orders.createdAt));
  const costs = await db.select().from(schema.costLedger).orderBy(asc(schema.costLedger.createdAt));
  return { orders, costs };
}
