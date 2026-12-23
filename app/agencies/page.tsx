import { JsonLd } from "@/components/JsonLd";
import { breadcrumbLd, faqLd, pageMeta } from "@/lib/seo";
import { AgencyBuyForm } from "@/components/AgencyBuyForm";
import { AgencyTrialForm } from "@/components/AgencyTrialForm";
import { GUARANTEE } from "@/lib/guarantee";

export const metadata = pageMeta({
  title: "White-label AI visibility (GEO) audits for agencies",
  description:
    "Resell AI search visibility audits under your brand: what ChatGPT, Perplexity, Gemini, Claude and AI Overviews say about each client. 3 for $129, 10 for $399.",
  path: "/agencies",
});

const AGENCY_FAQ: [string, string][] = [
  ["Do my clients see WhyThem?", "No. Reports carry your logo, colours and booking link. A small 'Powered by WhyThem' line appears only if you switch it on in your settings."],
  ["What does a report cost me?", "$43 a report in the 3-pack ($129), $39.90 in the 10-pack ($399) and under $40 in the 25-pack ($999), which also includes 5 Pro reports. Credits never expire, and you can try one report free."],
  ["Is there a subscription?", "No. You buy a pack once and use the credits whenever a client or prospect needs a report."],
  ["Which countries and languages do reports cover?", "Every question is asked in English from a US location, and Google AI Overviews are US results. For clients whose buyers search mainly in another country or language, results there may differ: email us first and we'll tell you honestly whether a report fits."],
  ["Can I use the free quick checks for outreach?", "Yes. Every pack includes free quick checks you can run on prospects and send as a hook: who AI recommends instead of them, from 10 live answers."],
];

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

      <h2 className="mt-12 text-2xl font-semibold tracking-tight">Try one report free</h2>
      <AgencyTrialForm />

      <h2 className="mt-12 text-2xl font-semibold tracking-tight">Agency packs</h2>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <AgencyBuyForm tier="agency3" name="Starter: 3 reports" price="$129" note="3 Snapshot reports + 6 quick checks · $43 per report" />
        <AgencyBuyForm tier="agency10" name="10-report pack" price="$399" note="10 Snapshot reports + 20 quick checks · $39.90 per report" featured />
        <AgencyBuyForm tier="agency25" name="25-report pack" price="$999" note="25 Snapshot + 5 Pro reports + 50 quick checks · under $40 per report" />
      </div>
      <p className="mt-4 text-sm text-muted">
        Unused credits are refundable within 14 days. Each report you run carries the same {GUARANTEE.short.toLowerCase()} for your client. Productised AI-search audits sell for $440 to
        $1,500 and consultant audits for $1,500 to $5,000 (
        <a href="https://www.gtm8020.com/blog/geo-audit-cost" target="_blank" rel="noreferrer" className="underline underline-offset-2">
          GTM 80/20 price survey, October 2026
        </a>
        ); your cost is under $45 a report.
      </p>
      <div className="card mt-10 p-6">
        <h2 className="font-medium">Referral programme: earn 30%</h2>
        <p className="mt-2 text-sm text-muted">
          Every agency account gets a referral link. Earn 30% of every purchase made through it within 30 days of the click: reports, upgrades or agency packs. Paid out monthly after the
          refund window; self-referrals and refunded orders don&apos;t count.
        </p>
      </div>
      <p className="mt-6 text-sm text-muted">
        Already have a pack? <a className="underline" href="/agency/signin">Sign in</a>.
      </p>
      <section className="mt-16 max-w-3xl">
        <h2 className="text-2xl font-semibold tracking-tight">Agency questions</h2>
        <div className="mt-6 divide-y divide-line">
          {AGENCY_FAQ.map(([q, a]) => (
            <details key={q} className="py-4">
              <summary className="cursor-pointer list-none font-medium">{q}</summary>
              <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>
      <JsonLd data={[faqLd(AGENCY_FAQ), breadcrumbLd([["Home", "/"], ["Agencies", "/agencies"]])]} />
    </div>
  );
}
