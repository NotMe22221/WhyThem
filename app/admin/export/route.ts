import { NextRequest } from "next/server";
import { adminApiAuth } from "@/lib/admin-api";
import { exportData, orderDispute, orderFee, profitSummary, toCsv } from "@/lib/export";

const usd = (c: number) => (c / 100).toFixed(2);

/** Private export for the Hackmas judges: orders (no customer emails), cost ledger, and the profit summary. */
export async function GET(req: NextRequest) {
  const denied = await adminApiAuth(req);
  if (denied) return denied.status === 404 ? new Response("Unauthorized", { status: 401 }) : denied;
  const file = req.nextUrl.searchParams.get("file");
  const { orders, costs } = await exportData();
  const stamp = new Date().toISOString().slice(0, 10);
  const csv = (name: string, body: string) =>
    new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="whythem-${name}-${stamp}.csv"`, "cache-control": "no-store" } });

  if (file === "orders")
    return csv(
      "orders",
      toCsv(
        ["order_id", "created_at", "paid_at", "tier", "status", "livemode", "currency", "amount", "list_price", "discount", "friend_discount", "refunded", "stripe_fee", "stripe_fee_estimated", "dispute_held", "dispute_fee", "net", "addons", "referral_code", "stripe_payment_intent", "stripe_charge", "stripe_checkout_session"],
        orders.map((o) => {
          const m = (o.metadata ?? {}) as { ref?: string; listCents?: number; discountCents?: number; friendDiscountCents?: number };
          const fee = orderFee(o);
          const d = orderDispute(o);
          return [o.id, o.createdAt, o.paidAt, o.tier, o.status, o.livemode, o.currency, usd(o.amountCents), m.listCents != null ? usd(m.listCents) : "", m.discountCents ? usd(m.discountCents) : "", m.friendDiscountCents ? usd(m.friendDiscountCents) : "", usd(o.refundedCents), fee.cents ? usd(fee.cents) : o.stripeFeeCents != null ? usd(0) : "", fee.estimated ? "yes" : "", d.heldCents ? usd(d.heldCents) : "", d.feeCents ? usd(d.feeCents) : "", o.netCents != null ? usd(o.netCents) : "", (o.addons ?? []).join("|"), m.ref ?? "", o.stripePaymentIntentId, o.stripeChargeId, o.stripeCheckoutSessionId];
        }),
      ),
    );
  if (file === "costs")
    return csv(
      "costs",
      toCsv(
        ["created_at", "category", "provider", "operation", "units", "cost_usd", "report_id", "order_id", "note"],
        costs.map((c) => [c.createdAt, c.category, c.provider, c.operation, c.units, Number(c.costUsd).toFixed(6), c.reportId, c.orderId, c.note]),
      ),
    );
  if (file === "summary") {
    const s = profitSummary(orders, costs);
    return csv(
      "profit-summary",
      toCsv(
        ["metric", "usd"],
        [
          ["gross_revenue_live", usd(s.gross)],
          ["refunds", usd(s.refunds)],
          ["chargebacks_disputed", usd(s.disputed)],
          ["stripe_fees", usd(s.fees)],
          ["stripe_fees_estimated_orders", String(s.feesEstimated)],
          ["dispute_fees", usd(s.disputeFees)],
          ["direct_product_costs", usd(s.direct)],
          ["marketing_costs_incl_referrals", usd(s.marketing)],
          ["profit", usd(s.profit)],
          ["paid_orders_live", String(s.paidOrders)],
        ],
      ),
    );
  }
  const link = (f: string, l: string) => `<li><a href="/admin/export?file=${f}">${l}</a></li>`;
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Export · WhyThem</title><body style="font-family:system-ui;max-width:640px;margin:10vh auto;padding:0 20px;line-height:1.6"><p><a href="/admin">← Admin</a></p><h1>Export for the judges</h1><p>Hackmas asks for a private export of orders, refunds, chargebacks and fees, plus marketing and delivery cost records. Orders contain no customer emails. Test-mode orders are included but marked <code>livemode=false</code> and excluded from the summary.</p><ul>${link("summary", "Profit summary (CSV)")}${link("orders", "Orders, refunds and Stripe fees (CSV)")}${link("costs", "Cost ledger: AI/API costs and marketing (CSV)")}</ul></body>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}
