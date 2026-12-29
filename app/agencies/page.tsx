import { JsonLd } from "@/components/JsonLd";
import { breadcrumbLd, faqLd, pageMeta } from "@/lib/seo";
import { AgencyBuyForm } from "@/components/AgencyBuyForm";
import { AgencyTrialForm } from "@/components/AgencyTrialForm";
import { GUARANTEE } from "@/lib/guarantee";
import { ScorecardPreview } from "@/components/marketing/ReportPreview";
import { CheckIcon, ChevronDownIcon } from "@/components/ui/icons";
import { PRESETS } from "@/lib/pipeline/presets";
import { packCredits } from "@/lib/money";
import { WhiteLabelSample } from "./WhiteLabelSample";
import { LicenseNudge } from "@/components/LicenseNudge";

export const metadata = pageMeta({
  title: "White-label AI visibility (GEO) audits for agencies",
  description:
    "Resell AI search visibility audits under your brand: what ChatGPT, Perplexity, Gemini, Claude and AI Overviews say about each client. 3 for $129, 10 for $399.",
  path: "/agencies",
});

const AGENCY_FAQ: [string, string][] = [
  [
    "Do my clients see WhyThem?",
    "Your logo, colours and booking link are on every page and PDF, and the page title and link preview show your client's name and your agency. The links are hosted on whythem.dev, so the address bar shows our domain. A 'Powered by WhyThem' line appears only if you switch it on.",
  ],
  ["What does a report cost me?", "$43 a report in the 3-pack ($129), $39.90 in the 10-pack ($399) and under $40 in the 25-pack ($999), which also includes 5 Pro reports. Credits never expire, and you can try one report free."],
  ["Is there a subscription?", "No. You buy a pack once and use the credits whenever a client or prospect needs a report."],
  ["Which countries and languages do reports cover?", "Every question is asked in English from a US location, and Google AI Overviews are US results. For clients whose buyers search mainly in another country or language, results there may differ: email us first and we'll tell you honestly whether a report fits."],
  [
    "Will I know when a client opens the report?",
    "Yes. Send the client link from your dashboard and each report shows how often it was opened and when; we email you the first time it's opened. Link previews from Slack, LinkedIn, WhatsApp and similar apps, and repeat opens within 30 minutes, don't count. IP addresses aren't stored.",
  ],
  [
    "Can I re-run a client's report later?",
    "Yes, from 7 days after it finishes, for 1 credit of the same type. It asks the same questions about the same competitors again and shows what changed, separating clear changes from normal run-to-run variation, so you can show a client progress honestly.",
  ],
  ["Can I use the free quick checks for outreach?", "Yes. Every pack includes free quick checks you can run on prospects and send as a hook: who AI recommends instead of them, from 10 live answers."],
];

const engines = (k: "snapshot" | "pro") => Object.keys(PRESETS[k].runs).filter((e) => e !== "web_answer").length;

/** Snapshot vs Pro, from the same presets the pipeline runs (lib/pipeline/presets.ts). */
const CLIENT_GETS: [string, string | boolean, string | boolean][] = [
  ["Buyer questions asked", `${PRESETS.snapshot.promptCount}`, `${PRESETS.pro.promptCount}`],
  ["AI engines (ChatGPT, Gemini, Perplexity, Claude, Google AI Overviews)", `${engines("snapshot")}`, `${engines("pro")}, plus live web answers on the top 10 questions`],
  ["Competitor share of voice", true, true],
  ["Map of the pages AI cites", true, true],
  ["Outreach list: the pages to get onto", "Top 8 pages", "Full list"],
  ["Technical checks", true, true],
  ["30/60/90-day action plan", true, true],
  ["Fact-check of what AI says about the client", false, true],
  ["Fix kit: FAQ, comparison page and pitch emails, drafted", false, true],
  ["Your logo, colours and booking link", true, true],
];

function Cell({ v }: { v: string | boolean }) {
  return (
    <td className="p-3 align-top sm:p-4">
      {typeof v === "string" ? (
        v
      ) : v ? (
        <>
          <CheckIcon size={18} className="text-accent" aria-hidden />
          <span className="sr-only">Included</span>
        </>
      ) : (
        <span className="text-muted">
          <span aria-hidden>–</span>
          <span className="sr-only">Not included</span>
        </span>
      )}
    </td>
  );
}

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
              Try it free
            </a>
            <a href="#packs" className="btn-ghost">
              See agency packs
            </a>
          </div>
          <dl className="mt-10 grid gap-6 border-t border-line pt-8 sm:grid-cols-3">
            {[
              ["Your brand", "Your logo, colours and booking link on every page and PDF. Links are hosted on whythem.dev."],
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
              Try it free
            </h2>
            <p className="mt-3 leading-relaxed text-muted">1 white-label Snapshot plus 5 quick checks for prospects. No card.</p>
          </div>
          <div className="lg:col-span-8">
            <AgencyTrialForm />
          </div>
        </div>
      </section>

      <section className="mt-24" aria-labelledby="gets-h">
        <h2 id="gets-h" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          What your client gets
        </h2>
        <p className="mt-3 max-w-[65ch] leading-relaxed text-muted">
          Both are white-label: a web report your client can open on any device, a PDF, and an action plan. Every pack also includes quick checks ({PRESETS.teaser.promptCount}{" "}
          questions on ChatGPT and Perplexity) to send to prospects.
        </p>
        <div className="mt-8 overflow-hidden rounded-2xl border border-line">
          <table className="w-full text-left text-sm sm:text-[15px]">
            <thead className="border-b border-line bg-surface-muted text-sm">
              <tr>
                <th scope="col" className="p-3 font-medium text-muted sm:p-4">
                  <span className="sr-only">Feature</span>
                </th>
                <th scope="col" className="w-[26%] p-3 font-semibold sm:w-[24%] sm:p-4">
                  Snapshot
                </th>
                <th scope="col" className="w-[26%] p-3 font-semibold sm:w-[24%] sm:p-4">
                  Pro
                </th>
              </tr>
            </thead>
            <tbody>
              {CLIENT_GETS.map(([what, snap, pro]) => (
                <tr key={what} className="border-b border-line/70 last:border-0">
                  <th scope="row" className="p-3 font-normal sm:p-4">
                    {what}
                  </th>
                  <Cell v={snap} />
                  <Cell v={pro} />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted">Every pack includes Snapshots; the 25-pack also includes {packCredits("agency25").pro} Pro reports.</p>
      </section>

      <WhiteLabelSample />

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
        <LicenseNudge className="mt-3 max-w-[75ch] text-sm leading-relaxed text-muted" lead="Don't need your own branding on the report?" />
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
