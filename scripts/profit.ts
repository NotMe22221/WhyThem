// Usage: node --conditions=react-server --import tsx scripts/profit.ts [--csv]
// Contest-style verified profit (same formula as /admin and the judges' export, lib/export.ts profitSummary):
// revenue actually charged − refunds − disputes − Stripe fees − dispute fees − direct product costs − marketing.
import { getDb, schema } from "@/lib/db";
import { orderDispute, orderFee, profitSummary } from "@/lib/export";
import { isRevenueStatus } from "@/lib/money";

async function main() {
  const db = await getDb();
  const all = await db.select().from(schema.orders);
  const costs = await db.select().from(schema.costLedger);
  const s = profitSummary(all, costs);
  const orders = all.filter((o) => o.livemode && isRevenueStatus(o.status));
  const f = (c: number) => (c / 100).toFixed(2);
  if (process.argv.includes("--csv")) {
    console.log("date,tier,amount_usd,refunded_usd,fee_usd,fee_estimated,dispute_held_usd,dispute_fee_usd,status,stripe_payment_intent");
    for (const o of orders) {
      const fee = orderFee(o);
      const d = orderDispute(o);
      console.log([o.paidAt?.toISOString() ?? "", o.tier, f(o.amountCents), f(o.refundedCents), f(fee.cents), fee.estimated ? "yes" : "", f(d.heldCents), f(d.feeCents), o.status, o.stripePaymentIntentId ?? ""].join(","));
    }
  } else {
    const d = (c: number) => `$${f(c)}`;
    console.table({
      orders: orders.length,
      gross: d(s.gross),
      refunds: d(s.refunds),
      disputes: d(s.disputed),
      stripeFees: d(s.fees) + (s.feesEstimated ? ` (${s.feesEstimated} estimated)` : ""),
      disputeFees: d(s.disputeFees),
      directCosts: d(s.direct),
      marketing: d(s.marketing),
      profit: d(s.profit),
    });
  }
  process.exit(0);
}
main();
