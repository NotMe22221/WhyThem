import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refund policy — WhyThem" };

export default function Refunds() {
  return (
    <article className="prose-page mx-auto max-w-3xl px-5 py-16">
      <h1>Refund policy</h1>
      <p>We want you to be happy with your report. Here&apos;s exactly how refunds work.</p>
      <h2>If something goes wrong on our side</h2>
      <ul>
        <li>If any AI engine fails during your run, we re-run it at no charge and update your report.</li>
        <li>If your report isn&apos;t delivered within 24 hours of payment, you get a full refund automatically on request.</li>
      </ul>
      <h2>7-day guarantee</h2>
      <p>
        If your report doesn&apos;t include what the pricing page lists for your tier, email us within 7 days of purchase and we&apos;ll refund you in full. Just reply to your
        report email.
      </p>
      <h2>What we can&apos;t refund</h2>
      <ul>
        <li>Disagreement with what AI engines said. We report their answers faithfully; we don&apos;t control them.</li>
        <li>Agency credits that have already been used. Unused credits in a pack can be refunded within 14 days of purchase.</li>
      </ul>
      <p>Refunds go back to the original payment method and usually appear within 5–10 business days.</p>
    </article>
  );
}
