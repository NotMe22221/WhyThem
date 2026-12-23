import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/session";
import { stripe, describeStripeError, lineItem } from "@/lib/stripe";
import { appUrl } from "@/lib/env";
import { PROMOS, promoLabel } from "@/lib/promos";
import { PageLoading } from "@/components/PageLoading";

export const metadata: Metadata = { title: "Promo codes", robots: { index: false } };

/** Create (or re-activate) every hidden promo code in Stripe, then check that Checkout really accepts promotion codes. */
async function createPromos() {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const s = stripe();
  if (!s) redirect("/admin/promos?r=" + encodeURIComponent("Stripe is not configured."));
  const lines: string[] = [];
  for (const p of PROMOS) {
    try {
      const existing = await s.promotionCodes.list({ code: p.code, limit: 1 });
      if (existing.data[0]) {
        if (!existing.data[0].active) await s.promotionCodes.update(existing.data[0].id, { active: true });
        lines.push(`${p.code}: already exists${existing.data[0].active ? "" : " (re-activated)"}`);
        continue;
      }
      const coupon = await s.coupons.create({
        name: `WhyThem ${p.code} (${promoLabel(p)})`,
        duration: "once",
        ...(p.percentOff ? { percent_off: p.percentOff } : { amount_off: p.amountOffCents, currency: "usd" }),
      });
      await s.promotionCodes.create({
        promotion: { type: "coupon", coupon: coupon.id },
        code: p.code,
        max_redemptions: p.maxRedemptions,
        ...(p.minimumCents ? { restrictions: { minimum_amount: p.minimumCents, minimum_amount_currency: "usd" } } : {}),
      });
      lines.push(`${p.code}: created (${promoLabel(p)}, max ${p.maxRedemptions} uses)`);
    } catch (err) {
      const e = describeStripeError(err);
      lines.push(`${p.code}: FAILED: ${e.detail ?? e.type}`);
    }
  }
  // Does Checkout on this account accept codes? (Some account setups reject the option.) Test with a session we expire at once.
  try {
    const t = await s.checkout.sessions.create({
      mode: "payment",
      line_items: [lineItem("Promo code test (expired immediately)", 4900)],
      allow_promotion_codes: true,
      success_url: `${appUrl}/admin/promos`,
      cancel_url: `${appUrl}/admin/promos`,
    });
    await s.checkout.sessions.expire(t.id).catch(() => {});
    lines.push("Checkout test: promotion codes ARE accepted on this Stripe account.");
  } catch (err) {
    const e = describeStripeError(err);
    lines.push(`Checkout test: promotion codes are NOT accepted (${e.detail ?? e.type}). Codes exist but buyers can't enter them.`);
  }
  redirect("/admin/promos?r=" + encodeURIComponent(lines.join("\n")));
}

async function PromosInner(props: PageProps<"/admin/promos">) {
  if (!(await isAdmin())) redirect("/admin");
  const r = (await props.searchParams).r;
  const result = typeof r === "string" ? r : null;
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <p className="text-sm">
        <Link href="/admin" className="underline">
          Admin
        </Link>{" "}
        / Promo codes
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Hidden promo codes</h1>
      <p className="mt-2 text-muted">
        Easter-egg discount codes hidden around the site. Buyers type them on Stripe&apos;s payment page (&ldquo;Add promotion code&rdquo;). Each has a usage cap so a leaked code
        can&apos;t drain profit; change caps in lib/promos.ts.
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="py-2 pr-4 font-medium">Code</th>
              <th className="py-2 pr-4 font-medium">Discount</th>
              <th className="py-2 pr-4 font-medium">Max uses</th>
              <th className="py-2 font-medium">Hidden in</th>
            </tr>
          </thead>
          <tbody>
            {PROMOS.map((p) => (
              <tr key={p.code} className="border-b border-line/70 align-top">
                <td className="py-2 pr-4 font-mono">{p.code}</td>
                <td className="py-2 pr-4">
                  {promoLabel(p)}
                  {p.minimumCents ? ` (orders from $${p.minimumCents / 100})` : ""}
                </td>
                <td className="py-2 pr-4">{p.maxRedemptions}</td>
                <td className="py-2">{p.hiddenIn}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form action={createPromos} className="mt-6">
        <button className="btn-primary">Create / check codes in Stripe</button>
        <p className="mt-2 text-xs text-muted">Safe to press again: existing codes are left as they are.</p>
      </form>
      {result && <pre className="card mt-6 whitespace-pre-wrap p-4 text-sm">{result}</pre>}
    </div>
  );
}

export default function PromosPage(props: PageProps<"/admin/promos">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PromosInner {...props} />
    </Suspense>
  );
}
