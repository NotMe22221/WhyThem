import { pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import { env } from "@/lib/env";
import { POSTAL_ADDRESS, SUPPORT_EMAIL } from "@/lib/site";
import { LICENSE_REFUND_DAYS, LICENSE_SHUTDOWN_NOTICE_DAYS } from "@/lib/offer-copy";

export const metadata: Metadata = pageMeta({
  title: "Terms of service",
  description: "Terms for WhyThem's one-time AI search visibility reports: what we deliver, what we don't promise, agency and referral terms, friend referrals, report licenses, payments and refunds.",
  path: "/legal/terms",
});

export default function Terms() {
  return (
    <article className="prose-page mx-auto max-w-3xl px-5 pt-10 pb-20 sm:pt-14">
      <p className="kicker">Legal</p>
      <h1>Terms of service</h1>
      <p className="not-prose mt-4 text-sm text-muted">Last updated: December 29, 2026.</p>
      <h2>The service</h2>
      <p>
        WhyThem produces one-time reports showing how AI assistants and AI search engines answer questions related to your business. Reports are delivered online and by
        email. There is no subscription.
      </p>
      <h2>What we do and don&apos;t promise</h2>
      <ul>
        <li>We collect real answers from the engines named in your report, on the date shown, and report them faithfully.</li>
        <li>AI answers change over time and vary between users. We don&apos;t guarantee any future ranking, mention or traffic.</li>
        <li>Recommendations are based on published research and our analysis; you decide what to implement.</li>
      </ul>
      <h2>Acceptable use</h2>
      <p>Only request reports for websites you own, represent, or are evaluating for legitimate business purposes. Don&apos;t use the service to harass or misrepresent anyone.</p>
      <h2>Agency use</h2>
      <p>Agencies may resell reports under their own brand. Agencies are responsible for their own client relationships and claims they make to clients.</p>
      <h2>Agency referral programme</h2>
      <p>
        Agency accounts can share a referral link. Purchases made within 30 days of a click on that link earn the referrer 30% of the amount paid, excluding refunded or
        disputed orders and purchases by the referrer itself. Report licenses don&apos;t earn commission. Commissions are paid monthly after the refund window, by bank transfer or
        PayPal. We may change or end the programme with notice; commissions already earned will be paid.
      </p>
      <h2 id="referrals">Referrals</h2>
      <p>
        Buyers of a Snapshot or Pro Report can share a personal invite link. A friend who opens it gets 20% off their first Snapshot or Pro Report (not done-for-you, upgrades,
        re-runs or agency packs). Once the friend has kept their report past the 7-day refund window, the referrer gets one free re-run of their latest report, up to 5 a month.
        Rewards are re-runs, never cash, and can&apos;t be transferred.
      </p>
      <ul>
        <li>No self-referrals: your own email, another address at your company, or a site you already bought a report for don&apos;t qualify.</li>
        <li>First purchase only: the discount applies to someone who has never bought from us.</li>
        <li>The friend discount can&apos;t be combined with promo codes.</li>
        <li>A refunded or disputed order earns no reward, and we may void rewards or discounts obtained by abuse (for example, fake accounts).</li>
        <li>We may pause or end the referral programme at any time; rewards already unlocked stay usable.</li>
      </ul>
      <h2 id="licenses">Licenses</h2>
      <p>
        A license is one payment for a set number of reports of one kind (for example 5 Pro Reports), with a license key that runs them. Its price is a multiple of that
        report&apos;s early-buyer price on the day you buy, and it counts toward early-buyer pricing as that number of reports sold.
      </p>
      <ul>
        <li>
          The reports on a license don&apos;t expire for as long as WhyThem operates. Each report runs on the website you choose and has the same contents as that report bought on its
          own. Refunds work differently: see below.
        </li>
        <li>The key is a bearer secret, like a password: anyone who has it can run reports with it. Share it only with people you want to use it, such as your team or a client. We store only a fingerprint of it and can&apos;t show it again; you get it once on screen and by email. If you lose it, we can replace it with a new key (the old one then stops working).</li>
        <li>Licenses can&apos;t be combined with promo codes, friend discounts or price holds, and don&apos;t earn referral commission.</li>
        <li>
          Refunds cover unused reports only: within {LICENSE_REFUND_DAYS} days of purchase, we refund the reports you haven&apos;t run, at the license&apos;s per-report price, and remove
          them from the license. Reports run with a license are covered by this rule only, not by the 7-day money-back guarantee for reports bought on their own, so a report
          you&apos;ve already run isn&apos;t refundable. A full refund or a payment dispute deactivates the license. Reports already run stay yours.
        </li>
        <li>If WhyThem ever stops operating, we&apos;ll give at least {LICENSE_SHUTDOWN_NOTICE_DAYS} days&apos; notice by email so you can use your remaining reports.</li>
      </ul>
      <h2>Payment and refunds</h2>
      <p>
        Prices are shown in USD before checkout. Payments are processed by Stripe. Snapshot and Pro reports, upgrades and add-ons come with a 7-day money-back guarantee; done-for-you, agency packs and <a href="#licenses">licenses</a> have their own terms. See our{" "}
        <a href="/legal/refunds">refund policy</a>.
      </p>
      <h2>Liability</h2>
      <p>To the extent permitted by law, our total liability for any claim is limited to the amount you paid for the report in question.</p>
      <h2>Contact</h2>
      <p>
        {env.FOUNDER_NAME} · {SUPPORT_EMAIL ? <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> : "reply to any email from us"}
        {POSTAL_ADDRESS ? <> · {POSTAL_ADDRESS}</> : null}
      </p>
    </article>
  );
}
