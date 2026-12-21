// Usage: node --conditions=react-server --import tsx scripts/profit.ts [--csv]
// Contest-style verified profit: revenue − refunds − disputes − Stripe fees − direct product costs − marketing.
import { getDb, schema } from "@/lib/db";

async function main() {
  const db = await getDb();
  const orders = (await db.select().from(schema.orders)).filter((o) => o.livemode && !["pending", "dev_unpaid"].includes(o.status));
  const costs = await db.select().from(schema.costLedger);
  const cents = (usd: string | number) => Math.round(Number(usd) * 100);
  const gross = orders.reduce((s, o) => s + o.amountCents, 0);
  const refunds = orders.reduce((s, o) => s + (o.refundedCents ?? 0), 0);
  const disputes = orders.filter((o) => o.status === "disputed").reduce((s, o) => s + o.amountCents, 0);
  const fees = orders.reduce((s, o) => s + (o.stripeFeeCents ?? 0), 0);
  const direct = costs.filter((c) => c.category === "direct_product").reduce((s, c) => s + cents(c.costUsd), 0);
  const marketing = costs.filter((c) => c.category === "marketing").reduce((s, c) => s + cents(c.costUsd), 0);
  const profit = gross - refunds - disputes - fees - direct - marketing;
  if (process.argv.includes("--csv")) {
    console.log("date,tier,amount_usd,fee_usd,status,stripe_payment_intent");
    for (const o of orders) console.log([o.paidAt?.toISOString() ?? "", o.tier, (o.amountCents / 100).toFixed(2), ((o.stripeFeeCents ?? 0) / 100).toFixed(2), o.status, o.stripePaymentIntentId ?? ""].join(","));
  } else {
    const f = (c: number) => `$${(c / 100).toFixed(2)}`;
    console.table({ orders: orders.length, gross: f(gross), refunds: f(refunds), disputes: f(disputes), stripeFees: f(fees), directCosts: f(direct), marketing: f(marketing), profit: f(profit) });
  }
  process.exit(0);
}
main();
