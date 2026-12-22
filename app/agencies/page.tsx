import type { Metadata } from "next";
import { AgencyBuyForm } from "@/components/AgencyBuyForm";
import { AgencyTrialForm } from "@/components/AgencyTrialForm";
import { GUARANTEE } from "@/lib/guarantee";

export const metadata: Metadata = {
  title: "White-label AI visibility reports for agencies",
  description: "Sell AI search (GEO) audits under your own brand. From $39.90 a report, one free trial report, no subscription.",
};

export default function AgenciesPage() {
  return (
    <div className="mx-auto max-w-5xl px-5 py-16">
      <p className="eyebrow">For SEO and marketing agencies</p>
      <h1 className="mt-3 max-w-3xl text-4xl font-semibold leading-tight tracking-tight">Sell AI-search audits under your brand, from $39.90 a report.</h1>
      <p className="mt-4 max-w-2xl text-muted">
        Every client is asking &ldquo;why doesn&apos;t ChatGPT recommend us?&rdquo; Give them a real answer: the questions buyers ask, what five AI engines say, who wins, which
        pages the engines cite, and a ranked fix plan. Your logo, your colours, your booking link.
      </p>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {[
          ["Your brand", "Your logo, colours and booking link on every report. No mention of us unless you want it."],
          ["Credits never expire", "Pay once. Run a report whenever a prospect or client needs one."],
          ["Lead magnets included", "Every pack includes free quick checks to use as cold-outreach hooks."],
        ].map(([t, d]) => (
          <div key={t} className="card p-5">
            <p className="font-medium">{t}</p>
            <p className="mt-2 text-sm text-muted">{d}</p>
          </div>
        ))}
      </div>

      <AgencyTrialForm />

      <div className="mt-12 grid gap-6 lg:grid-cols-3">
        <AgencyBuyForm tier="agency3" name="Starter: 3 reports" price="$129" note="3 Snapshot reports + 6 quick checks · $43 per report" />
        <AgencyBuyForm tier="agency10" name="10-report pack" price="$399" note="10 Snapshot reports + 20 quick checks · $39.90 per report" featured />
        <AgencyBuyForm tier="agency25" name="25-report pack" price="$999" note="25 Snapshot + 5 Pro reports + 50 quick checks · under $40 per report" />
      </div>
      <p className="mt-4 text-sm text-muted">
        Unused credits are refundable within 14 days. Each report you run carries the same {GUARANTEE.short.toLowerCase()} for your client. Agencies typically sell an AI-search audit
        for $500–$5,000; your cost is under $45.
      </p>
      <div className="card mt-10 p-6">
        <p className="font-medium">Referral programme: earn 30%</p>
        <p className="mt-2 text-sm text-muted">
          Every agency account gets a referral link. Earn 30% of every purchase made through it within 30 days of the click: reports, upgrades or agency packs. Paid out monthly after the
          refund window; self-referrals and refunded orders don&apos;t count.
        </p>
      </div>
      <p className="mt-6 text-sm text-muted">
        Already have a pack? <a className="underline" href="/agency/signin">Sign in</a>.
      </p>
    </div>
  );
}
