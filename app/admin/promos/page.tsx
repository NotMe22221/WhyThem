import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/session";
import { stripe, describeStripeError, lineItem } from "@/lib/stripe";
import { appUrl } from "@/lib/env";
import { ACTIVATE_EARLY_MS, PROMOS, promoLabel, type Promo } from "@/lib/promos";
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
        const ex = existing.data[0];
        // An expired code can't be re-activated (Stripe refuses): it stays as it is. A dated code whose start hasn't
        // come stays off: the hourly /api/cron/promos switches it on at its start (lib/promos.ts activatePromos).
        const expired = !!ex.expires_at && ex.expires_at * 1000 <= Date.now();
        const early = notStarted(p);
        const reactivate = !ex.active && !expired && !early;
        if (reactivate) await s.promotionCodes.update(ex.id, { active: true, ...(p.startsAt ? { metadata: { ...(ex.metadata ?? {}), activated: new Date().toISOString() } } : {}) });
        const until = ex.expires_at ? `, expires ${utc(ex.expires_at * 1000)}` : "";
        const state = expired ? " (expired)" : reactivate ? " (re-activated)" : !ex.active && early ? ` (off until ${utc(Date.parse(p.startsAt!))}, switched on automatically)` : "";
        lines.push(`${p.code}: already exists${state}${until}`);
        continue;
      }
      if (p.expiresAt && Date.parse(p.expiresAt) <= Date.now()) {
        lines.push(`${p.code}: not created (its expiry ${utc(Date.parse(p.expiresAt))} has passed)`);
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
        // A dated code is created switched off, so it can't be used before its start; the cron switches it on then.
        ...(notStarted(p) ? { active: false, metadata: { starts_at: p.startsAt! } } : {}),
        // A real deadline: Stripe stops accepting the code at this moment.
        ...(p.expiresAt ? { expires_at: Math.floor(Date.parse(p.expiresAt) / 1000) } : {}),
        ...(p.minimumCents ? { restrictions: { minimum_amount: p.minimumCents, minimum_amount_currency: "usd" } } : {}),
      });
      const off = notStarted(p) ? `, off until ${utc(Date.parse(p.startsAt!))} (switched on automatically)` : "";
      lines.push(`${p.code}: created (${promoLabel(p)}, max ${p.maxRedemptions} uses${off}${p.expiresAt ? `, expires ${utc(Date.parse(p.expiresAt))}` : ""})`);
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

/** A dated code whose start (less the couple of minutes the cron may run early) hasn't come yet. */
const notStarted = (p: Promo) => !!p.startsAt && Date.now() < Date.parse(p.startsAt) - ACTIVATE_EARLY_MS;

/** "2027-01-01 08:00 UTC". */
const utc = (ms: number) => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;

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
        can&apos;t drain profit; change caps in lib/promos.ts. A code with an expiry is created with Stripe&apos;s expires_at, so it stops working at that moment. A code with a start
        is created switched off and the hourly cron (/api/cron/promos) switches it on at its start, so create it any time before. Codes apply to any
        order that accepts promotion codes (Checkout line items are created per order, so a code can&apos;t be limited to one product).
      </p>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="py-2 pr-4 font-medium">Code</th>
              <th className="py-2 pr-4 font-medium">Discount</th>
              <th className="py-2 pr-4 font-medium">Max uses</th>
              <th className="py-2 pr-4 font-medium">Works</th>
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
                <td className="py-2 pr-4 whitespace-nowrap">
                  {p.startsAt ? `from ${utc(Date.parse(p.startsAt))}` : "now"}
                  <br />
                  {p.expiresAt ? `until ${utc(Date.parse(p.expiresAt))}` : "no expiry"}
                </td>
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
