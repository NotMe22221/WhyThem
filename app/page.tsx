import Link from "next/link";
import { TeaserForm } from "@/components/TeaserForm";
import { PricingCards } from "@/components/PricingCards";
import { Price } from "@/components/SlotPrice";
import { PriceLadder } from "@/components/PriceLadder";
import { ActivityLine } from "@/components/ActivityLine";
import { FOUNDER, whoAnswer } from "@/components/marketing/founder";
import { JsonLd } from "@/components/JsonLd";
import { PROOF } from "@/lib/offer-copy";
import { INDEPENDENCE, ONE_LINER, faqLd, organizationLd, pageMeta, abs, ORG_ID } from "@/lib/seo";
import { SUPPORT_EMAIL } from "@/lib/site";
import { LandingVideo } from "@/components/LandingVideo";
import { PlanPreview, ScorecardPreview, SourcesPreview, WhoWinsPreview } from "@/components/marketing/ReportPreview";
import { CheckIcon, ChevronDownIcon } from "@/components/ui/icons";
import { LicenseNudge } from "@/components/LicenseNudge";

export const metadata = pageMeta({
  title: "Who does AI recommend instead of you? Free AI visibility check · WhyThem",
  absoluteTitle: true,
  description:
    "See who ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews recommend instead of you, the pages they cite, and what to fix. Free 60-second check.",
  path: "/",
});

export default function Home() {
  return (
    <>
      {/* Hero: who it's for, the promise, the free check, and the product itself. */}
      <section id="check" className="mx-auto max-w-6xl scroll-mt-20 px-5 pt-7 pb-16 sm:pt-16 lg:pt-20 lg:pb-24">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-center lg:gap-12 xl:grid-cols-[minmax(0,1fr)_460px] xl:gap-14">
          <div className="min-w-0">
            <p className="kicker">
              <span className="sm:hidden">GEO / AEO report for B2B software</span>
              <span className="hidden sm:inline">AI search visibility (GEO / AEO) · built for B2B software and agencies</span>
            </p>
            <h1 className="mt-3 text-[2.375rem] leading-[1.04] font-semibold tracking-[-0.03em] text-balance sm:text-6xl lg:text-[3.25rem] xl:text-6xl">
              See who AI recommends <span className="text-accent">instead of you.</span>
            </h1>
            <p className="mt-4 max-w-[60ch] text-base leading-relaxed text-muted sm:hidden">
              We ask ChatGPT, Gemini, Perplexity, Claude and Google&apos;s AI Overviews your buyers&apos; questions, live, and show who they recommend instead of you
              and what to fix. One-time reports from <Price tier="snapshot" />, no subscription.
            </p>
            <p className="mt-6 hidden max-w-[60ch] text-lg leading-relaxed text-muted sm:block">
              WhyThem is an independent AI search visibility tool. We ask ChatGPT, Perplexity, Gemini, Claude and Google&apos;s AI Overviews the questions your
              buyers ask, live, then show who they recommend instead of you, the pages they read, and a ranked fix plan, with every number linked to the AI answers behind it. One-time
              reports from <Price tier="snapshot" />, no subscription. The check is free and takes about 60 seconds.
            </p>
            <div className="card mt-6 p-4 sm:mt-8 sm:p-5">
              <TeaserForm />
            </div>
            <ActivityLine className="mt-4" />
            <PriceLadder tiers={["pro"]} variant="line" className="mt-4 text-sm leading-relaxed text-muted" />
            <p className="mt-3 text-sm text-muted">
              Want to see what you get first?{" "}
              <Link href="/sample" className="btn-link">
                See a sample report
              </Link>
            </p>
          </div>
          <div>
            <ScorecardPreview />
            <p className="mt-3 text-center text-xs text-muted">
              Illustration with example data for a fictional brand.{" "}
              <Link href="/sample" className="underline underline-offset-2 hover:text-foreground">
                Open the full sample report
              </Link>
            </p>
          </div>
        </div>
        <p className="mt-10 border-t border-line pt-5 text-xs leading-relaxed text-muted lg:mt-14">
          <span className="font-medium text-foreground">Checks ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews</span> with live answers and web search on,
          not training data. {INDEPENDENCE}
        </p>
      </section>

      {/* Problem */}
      <section className="border-y border-line bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 sm:py-20 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 className="text-3xl leading-tight font-semibold tracking-tight sm:text-[2.25rem]">Your buyers stopped Googling first.</h2>
            <p className="mt-4 max-w-sm leading-relaxed text-muted">
              They ask an AI assistant for a shortlist. If you&apos;re not on it, you never hear about the deal.
            </p>
            <p className="mt-6 text-sm font-medium">Questions like these</p>
            <ul className="mt-2 flex flex-wrap gap-2" aria-label="Example buyer questions">
              {["Best CRM for a 10-person sales team", "Cheaper alternatives to Salesforce", "Which help desk software works with Slack?"].map((q) => (
                <li key={q} className="badge-outline">
                  {q}
                </li>
              ))}
            </ul>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">
              Built for B2B software companies and the agencies that market them. It works for any business whose buyers ask AI for a shortlist.
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8 sm:gap-x-10 lg:col-span-8">
            <Stat n="51%" text="of B2B software buyers now start their research in an AI chatbot more often than in Google." src="G2 AI Search Insight Report, 2026" href="https://learn.g2.com/g2-2026-ai-search-insight-report" />
            <Stat n="693%" text="more AI-referred visits to US retail sites in the 2025 holiday season than in 2024." src="Adobe Analytics, January 2026" href="https://news.adobe.com/news/2026/01/adobe-holiday-shopping-season" />
            <Stat n="<1%" text="of the time, ChatGPT and Google's AI gave the same list of brands twice for the same question. One manual check tells you almost nothing." src="SparkToro & Gumshoe, January 2026" href="https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/" />
            <Stat n="66%" text="of agencies say AI search optimization is the #1 new service clients are asking for." src="AgencyAnalytics 2026 benchmarks (494 agencies)" href="https://agencyanalytics.com/blog/agency-benchmarks-2026-ai-search" />
          </dl>
        </div>
      </section>

      {/* Explainer video slot: collapses to nothing while <LandingVideo /> renders null. */}
      <div className="mx-auto max-w-6xl px-5 pt-16 empty:hidden sm:pt-20">
        <LandingVideo />
      </div>

      {/* What you get: three report parts shown as they look, then the rest as a short list. */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:py-24" aria-labelledby="report-h">
        <div className="max-w-2xl">
          <h2 id="report-h" className="text-3xl leading-tight font-semibold tracking-tight sm:text-[2.25rem]">
            More than a score: who wins your buyers&apos; questions, the pages AI reads, and how to take them back.
          </h2>
          <p className="mt-4 text-lg leading-relaxed text-muted">What&apos;s in the report, shown with example data.</p>
        </div>

        <div className="mt-14 space-y-20 sm:mt-16 sm:space-y-24">
          <Feature
            title="Who AI recommends instead"
            text="Share of voice for every competitor, per engine, with the exact quotes. Including brands you didn't know AI was recommending."
            visual={<WhoWinsPreview />}
          />
          <Feature
            flip
            title="The pages AI reads"
            text="Every listicle, Reddit thread and review site the engines cited, and which ones leave you out. On Pro, that becomes an outreach list with drafted pitches."
            visual={<SourcesPreview />}
          />
          <Feature
            title="A 30/60/90-day plan your team can run"
            text="Fixes ranked by the strength of evidence behind them, not by what's easiest to sell. Every fix becomes a dated checklist: share it on WhatsApp or LinkedIn, or add it to your calendar, Notion, Trello or Asana."
            visual={<PlanPreview />}
          />
        </div>

        <div className="mt-20 border-t border-line pt-12 sm:mt-24">
          <h3 className="text-lg font-semibold">Also in every report</h3>
          <ul className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["What AI says about you", "Verbatim descriptions, plus the facts it gets wrong (pricing, features, location)."],
              ["Technical blockers", "Are AI crawlers blocked? Is your content invisible without JavaScript? Plain-English checks."],
              ["Every number, traced", `${PROOF.short}: open any rate or question and read the exact answers and cited sources. Nothing is a black box.`],
              ["Ready-to-paste fixes", "Comparison page outline, a facts page, pitch emails to listicle authors and a 4-week content plan.", "Pro"],
              ["Proof it worked", "A free re-run from day 7 to day 60: same questions, same engines, with a before/after comparison.", "Pro"],
            ].map(([t, d, tag]) => (
              <li key={t} className="flex gap-3">
                <span className="mt-1 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink">
                  <CheckIcon size={12} />
                </span>
                <span>
                  <span className="flex items-center gap-2 font-medium">
                    {t}
                    {tag ? <span className="badge-outline">{tag}</span> : null}
                  </span>
                  <span className="mt-1 block text-[15px] leading-relaxed text-muted">{d}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How it works */}
      <section className="bg-foreground text-white" aria-labelledby="how-h">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
          <div className="grid gap-12 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <h2 id="how-h" className="text-3xl leading-tight font-semibold tracking-tight sm:text-[2.25rem]">
                How it works
              </h2>
              <p className="mt-4 max-w-sm leading-relaxed text-stone-300">
                <strong className="font-semibold text-white">Why we ask every question several times.</strong> Ask ChatGPT the same question twice and you&apos;ll often
                get different brands. In one study the same list came back less than 1% of the time. So we report how often you appear, with a confidence range, never
                a made-up &ldquo;rank&rdquo;.
              </p>
              <Link href="/methodology" className="mt-5 inline-flex min-h-11 items-center gap-1.5 font-medium text-white underline decoration-stone-500 underline-offset-4 hover:decoration-white">
                Read the methodology
              </Link>
            </div>
            <ol className="grid gap-px overflow-hidden rounded-xl bg-white/10 sm:grid-cols-2 lg:col-span-8">
              {[
                ["Enter your domain", "We read your site and work out your category, buyers and competitors."],
                ["Review the questions", "See the buyer questions we'll ask. Edit, add or remove any of them."],
                ["We ask 5 AI engines", "ChatGPT, Gemini and Perplexity up to 3 times per question, because answers change from run to run."],
                ["Get your report", "A hosted report you can share, and a fix plan. The full report is usually ready in about 10 minutes."],
              ].map(([t, d], i) => (
                <li key={t} className="bg-foreground p-6 sm:p-7">
                  <span className="font-mono text-xs text-teal-300 tabular-nums">Step {i + 1}</span>
                  <h3 className="mt-2 text-lg font-semibold">{t}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-stone-300">{d}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Founder note: honest proof for a new product (no fake reviews, counters or timers). */}
      <section className="mx-auto max-w-3xl px-5 pt-20 sm:pt-24" aria-labelledby="why-h">
        <figure>
          <h2 id="why-h" className="text-sm font-medium text-accent">
            Why we built this
          </h2>
          <blockquote className="mt-4 space-y-4 text-xl leading-[1.55] tracking-[-0.005em] text-foreground sm:text-[22px]">
            <p>
              Founders kept pasting a single ChatGPT screenshot and either panicking or celebrating. One answer tells you almost nothing: ask again and you get a
              different list.
            </p>
            <p className="text-ink-soft">
              So WhyThem asks the questions your buyers ask, many times, across the AI engines they use, and reports how <em>often</em> you&apos;re mentioned, not a
              made-up rank. {PROOF.long} And the fix plan is ranked by published evidence, not by what&apos;s
              easiest to sell you.
            </p>
            <p className="text-ink-soft">It&apos;s a one-time report because most companies first need to know where they stand and what to fix, not another monthly dashboard.</p>
          </blockquote>
          <figcaption className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span aria-hidden className="h-px w-8 bg-line-strong" />
            <span>
              <span className="font-medium">{FOUNDER.name}</span>
              {FOUNDER.isPerson ? <span className="text-muted">, founder of WhyThem</span> : null}
            </span>
            <Link href="/about" className="btn-link">
              Who&apos;s behind WhyThem
            </Link>
          </figcaption>
        </figure>
      </section>

      {/* Pricing */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:py-24" id="pricing" aria-labelledby="pricing-h">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h2 id="pricing-h" className="text-3xl leading-tight font-semibold tracking-tight sm:text-[2.25rem]">
            Pay once. No subscription.
          </h2>
          <Link href="/pricing" className="btn-link text-sm">
            Compare plans in detail
          </Link>
        </div>
        <div className="mt-10">
          <PricingCards />
        </div>
        <LicenseNudge className="mt-6 text-sm leading-relaxed text-muted" />
      </section>

      <JsonLd
        data={[
          organizationLd(SUPPORT_EMAIL),
          { "@type": "WebSite", "@id": `${abs("/")}#website`, name: "WhyThem", url: abs("/"), description: ONE_LINER, publisher: { "@id": ORG_ID }, inLanguage: "en" },
          faqLd(FAQ),
        ]}
      />

      {/* FAQ */}
      <section className="border-t border-line bg-white" aria-labelledby="faq-h">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 sm:py-24 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2 id="faq-h" className="text-3xl leading-tight font-semibold tracking-tight sm:text-[2.25rem]">
              Questions
            </h2>
{SUPPORT_EMAIL ? (
              <p className="mt-4 max-w-xs leading-relaxed text-muted">
                Something else?{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`} className="btn-link">
                  Email us
                </a>{" "}
                and you&apos;ll get a reply from a person.
              </p>
            ) : null}
          </div>
          <div className="divide-y divide-line border-y border-line lg:col-span-8">
            {FAQ.map(([q, a]) => (
              <details key={q} className="disclosure">
                <summary>
                  {q}
                  <ChevronDownIcon size={18} />
                </summary>
                <p className="disclosure-body max-w-[65ch]">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="border-t border-line">
        <div className="mx-auto max-w-6xl px-5 py-20 sm:py-24">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-5">
              <h2 className="text-3xl leading-tight font-semibold tracking-tight sm:text-[2.25rem]">Find out who&apos;s getting your recommendations.</h2>
              <p className="mt-3 leading-relaxed text-muted">Takes about 60 seconds. No card, no sign-up.</p>
            </div>
            <div className="card p-4 sm:p-6 lg:col-span-7">
              <TeaserForm source="home-bottom" />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

const FAQ: [string, string][] = [
  ["Is this a subscription?", "No. You pay once and keep your report. The Pro Report includes one free re-run (any time from day 7 to day 60) with a before/after comparison; you can add one to a Snapshot for $39."],
  ["What happens after I pay?", "You'll see your report being built live, and we email you the link (usually about 10 minutes). You also get an action plan you can tick off, share with your team, or add to your calendar or task tool."],
  ["Which AI engines do you check?", "ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews. Each engine is labelled with how we collected it (from the consumer app or the API), because the two can differ."],
  ["Can you guarantee ChatGPT will recommend us?", "No, and nobody honestly can. We show where you stand, why, and the fixes with the best evidence behind them."],
  ["Is this a GEO or AEO audit?", "Yes. GEO (generative engine optimisation) and AEO (answer engine optimisation) are two names for the same goal: being a brand AI assistants recommend. WhyThem is a one-time GEO/AEO audit: it measures how often ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews mention you for your buyers' questions, and ranks the fixes by the evidence behind them. Nobody can guarantee the result."],
  ["How is this different from free AI visibility checkers?", "Use them: several are good, and our free check is deliberately small too (5 questions, 2 engines). HubSpot's AI Search Grader reads the model's training data; Ahrefs' free checker is a limited preview; Surfer's free audit runs live prompts but asks for an email and takes longer. The paid report asks 30 to 50 of your buyers' questions, which you can edit before you pay, live on 5 engines with web search on, up to 3 times each, shows every raw answer and cited page, and turns it into a ranked fix plan. The Pro Report also drafts the pages and pitches."],
  ["Won't a one-time report go stale?", "Partly, which is why we measure the way we do. The exact list of brands AI gives changes from run to run; how often each brand appears is steadier (SparkToro and Gumshoe, January 2026). So we report how often you're mentioned, with a 95% confidence range, not a rank. The Pro Report includes a re-run between day 7 and day 60 to measure what changed. If you need daily tracking of hundreds of prompts, a monitoring tool is the better buy."],
  ["Do you work with agencies?", "Yes: white-label reports under your own brand, from $39.90 a report (3 for $129, 10 for $399, 25 for $999), one free trial report, and a 30% referral programme for every agency account."],
  ["What if the report isn't useful?", "Reply within 7 days of purchase and we'll refund you in full, no questions asked. And if an engine fails during your run, we re-run it free."],
  ["How many times do you ask each question?", "On the Pro Report, ChatGPT, Gemini and Perplexity answer every question 3 times; Claude and Google AI Overviews answer once; live web-search answers cover your top 10 questions. The Snapshot asks ChatGPT and Gemini twice and the other engines once. The free check asks 5 questions once each on ChatGPT and Perplexity."],
  ["How precise are the numbers?", "Every mention rate comes with a 95% confidence range, because AI answers vary from run to run. The free check is a small sample and is labelled as one."],
  ["Which countries and languages do you cover?", "Every question is asked in English from a US location (Google AI Overviews are US results). If most of your buyers search in another country or language, your results there may differ. Email us before you buy and we'll tell you honestly whether a report is useful for you."],
  ["How is WhyThem different from Profound, Peec AI or Otterly?", "Those are monitoring tools: monthly subscriptions that track a set of prompts over time. WhyThem is a one-time report: where you stand today, who wins your buyers' questions, which pages the engines cite, and what to fix, paid once with no subscription. If you need weekly tracking of hundreds of prompts, a monitoring tool fits better."],
  ["Which AI assistants don't you check?", "Microsoft Copilot, Meta AI, Grok and DeepSeek aren't included yet."],
  ["Who's behind WhyThem?", whoAnswer()],
  ["Do you store my data?", "Only what's needed to deliver your report: your email, domain and the AI answers we collected. See our privacy policy."],
];

function Stat({ n, text, src, href }: { n: string; text: string; src: string; href?: string }) {
  return (
    <div className="border-t border-line pt-5">
      <dt className="text-[2rem] leading-none font-semibold tracking-tight tabular-nums sm:text-[2.75rem]">{n}</dt>
      <dd className="mt-3 text-sm leading-relaxed sm:text-[15px]">{text}</dd>
      <dd className="mt-2 text-xs text-muted">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-foreground hover:decoration-foreground">
            {src}
          </a>
        ) : (
          src
        )}
      </dd>
    </div>
  );
}

function Feature({ title, text, visual, flip }: { title: string; text: string; visual: React.ReactNode; flip?: boolean }) {
  return (
    <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-14">
      <div className={`lg:col-span-5 ${flip ? "lg:order-2" : ""}`}>
        <h3 className="text-2xl leading-tight font-semibold tracking-tight">{title}</h3>
        <p className="mt-3 max-w-[48ch] text-[17px] leading-relaxed text-muted">{text}</p>
      </div>
      <div className={`min-w-0 lg:col-span-7 ${flip ? "lg:order-1" : ""}`}>{visual}</div>
    </div>
  );
}
