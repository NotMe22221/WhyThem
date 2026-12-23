import { JsonLd } from "@/components/JsonLd";
import { breadcrumbLd, faqLd, pageMeta } from "@/lib/seo";
import { AgencyBuyForm } from "@/components/AgencyBuyForm";
import { AgencyTrialForm } from "@/components/AgencyTrialForm";
import { GUARANTEE } from "@/lib/guarantee";
import { ScorecardPreview } from "@/components/marketing/ReportPreview";
import { ChevronDownIcon } from "@/components/ui/icons";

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
    <div className="mx-auto max-w-6xl px-5 pt-12 pb-20 sm:pt-16">
      <section className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_440px] lg:items-center lg:gap-14">
        <div className="min-w-0">
          <p className="kicker">For SEO and marketing agencies</p>
          <h1 className="mt-3 text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">Sell AI-search audits under your brand, from $39.90 a report.</h1>
          <p className="mt-5 max-w-[60ch] text-lg leading-relaxed text-muted">
            Every client is asking &ldquo;why doesn&apos;t ChatGPT recommend us?&rdquo; Give them a real answer: the questions buyers ask, what five AI engines say, who wins,
            which pages the engines cite, and a ranked fix plan. Your logo, your colours, your booking link.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a href="#trial" className="btn-accent">
              Try one report free
            </a>
            <a href="#packs" className="btn-ghost">
              See agency packs
            </a>
          </div>
          <dl className="mt-10 grid gap-6 border-t border-line pt-8 sm:grid-cols-3">
            {[
              ["Your brand", "Your logo, colours and booking link on every report. No mention of us unless you want it."],
              ["Credits never expire", "Pay once. Run a report whenever a prospect or client needs one."],
              ["Lead magnets included", "Every pack includes free quick checks to use as cold-outreach hooks."],
            ].map(([t, d]) => (
              <div key={t}>
                <dt className="font-semibold">{t}</dt>
                <dd className="mt-1.5 text-[15px] leading-relaxed text-muted">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="min-w-0">
          <ScorecardPreview agency={{ name: "Your Agency", color: "#4338ca" }} />
          <p className="mt-3 text-center text-xs text-muted">White-label illustration with example data: your logo and colours replace ours.</p>
        </div>
      </section>

      <section id="trial" className="mt-24 scroll-mt-24" aria-labelledby="trial-h">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-4">
            <h2 id="trial-h" className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Try one report free
            </h2>
            <p className="mt-3 leading-relaxed text-muted">One white-label report on a prospect you&apos;re pitching. No card.</p>
          </div>
          <div className="lg:col-span-8">
            <AgencyTrialForm />
          </div>
        </div>
      </section>

      <section id="packs" className="mt-24 scroll-mt-24" aria-labelledby="packs-h">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="packs-h" className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Agency packs
          </h2>
          <p className="text-sm text-muted">
            Already have a pack?{" "}
            <a className="btn-link" href="/agency/signin">
              Sign in
            </a>
          </p>
        </div>
        <div className="mt-8">
          <AgencyBuyForm />
        </div>
        <p className="mt-5 max-w-[75ch] text-sm leading-relaxed text-muted">
          {GUARANTEE.agency} Productised AI-search audits sell for $440 to $1,500 and consultant audits for $1,500 to $5,000 (
          <a href="https://www.gtm8020.com/blog/geo-audit-cost" target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-foreground">
            GTM 80/20 price survey, October 2026
          </a>
          ); your cost is under $45 a report.
        </p>
      </section>

      <section className="mt-24 grid gap-6 rounded-2xl bg-surface-muted p-7 sm:p-10 lg:grid-cols-12 lg:items-center" aria-labelledby="ref-h">
        <h2 id="ref-h" className="text-2xl font-semibold tracking-tight lg:col-span-4">
          Referral programme: earn 30%
        </h2>
        <p className="leading-relaxed text-ink-soft lg:col-span-8">
          Every agency account gets a referral link. Earn 30% of every purchase made through it within 30 days of the click: reports, upgrades or agency packs. Paid out monthly
          after the refund window; self-referrals and refunded orders don&apos;t count.
        </p>
      </section>

      <section className="mt-24 grid gap-10 lg:grid-cols-12" aria-labelledby="afaq-h">
        <h2 id="afaq-h" className="text-2xl font-semibold tracking-tight sm:text-3xl lg:col-span-4">
          Agency questions
        </h2>
        <div className="divide-y divide-line border-y border-line lg:col-span-8">
          {AGENCY_FAQ.map(([q, a]) => (
            <details key={q} className="disclosure">
              <summary>
                {q}
                <ChevronDownIcon size={18} />
              </summary>
              <p className="disclosure-body max-w-[65ch]">{a}</p>
            </details>
          ))}
        </div>
      </section>
      <JsonLd data={[faqLd(AGENCY_FAQ), breadcrumbLd([["Home", "/"], ["Agencies", "/agencies"]])]} />
    </div>
  );
}
