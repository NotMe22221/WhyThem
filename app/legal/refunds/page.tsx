import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import { GUARANTEE } from "@/lib/guarantee";
import { SUPPORT_EMAIL } from "@/lib/site";
import { LICENSE_REFUND_DAYS } from "@/lib/offer-copy";

export const metadata: Metadata = pageMeta({
  title: "Refund policy: 7-day money-back guarantee",
  description: "Email us within 7 days of purchase for a full refund on any WhyThem report, no questions asked. Done-for-you and agency-pack refund terms included.",
  path: "/legal/refunds",
});

export default function Refunds() {
  return (
    <article className="prose-page mx-auto max-w-3xl px-5 pt-10 pb-20 sm:pt-14">
      <p className="kicker">Legal</p>
      <h1>Refund policy</h1>
      <p className="not-prose mt-4 text-sm text-muted">Last updated: December 22, 2026.</p>
      <h2>7-day money-back guarantee</h2>
      <p>
        {GUARANTEE.long} Reply to your report email{SUPPORT_EMAIL ? <> or write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></> : null} and we&apos;ll refund the
        full amount. This covers the Snapshot, the Pro Report, upgrades and add-ons.
      </p>
      {SUPPORT_EMAIL ? (
        <p className="not-prose mt-5">
          <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Refund request")}&body=${encodeURIComponent("Order email or report link:\n\n")}`} className="btn-ghost">
            Request a refund by email
          </a>
        </p>
      ) : null}
      <h2>If something goes wrong on our side</h2>
      <ul>
        <li>If an AI engine fails during your run, we re-run it at no charge and update your report.</li>
        <li>If your report isn&apos;t delivered within 24 hours of payment, you get a full refund on request, even after 7 days.</li>
      </ul>
      <h2>Done-for-you</h2>
      <p>If we haven&apos;t delivered everything listed for the done-for-you service within 7 days of purchase, you get a full refund on request.</p>
      <h2>Agency packs</h2>
      <p>Unused credits in a pack can be refunded within 14 days of purchase. Credits you&apos;ve already used to run reports can&apos;t be refunded.</p>
      <h2 id="licenses">Licenses</h2>
      <p>
        Unused reports on a license can be refunded within {LICENSE_REFUND_DAYS} days of purchase, at the license&apos;s per-report price; they&apos;re removed from the license, and a
        full refund deactivates it. Reports you&apos;ve already run with a license can&apos;t be refunded: the 7-day money-back guarantee covers reports bought on their own, not
        reports run with a license. See the <Link href="/legal/terms#licenses">license terms</Link>.
      </p>
      <p>Refunds go back to the original payment method and usually appear within 5–10 business days.</p>
      <h2>Not bought anything yet?</h2>
      <p>
        Start with the <Link href="/#check">free check</Link> (no card, no sign-up), or read a <Link href="/sample">sample report</Link> to see exactly what you&apos;d get.
        Prices are on the <Link href="/pricing">pricing page</Link>.
      </p>
    </article>
  );
}
