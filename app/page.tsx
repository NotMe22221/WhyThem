import Link from "next/link";
import { TeaserForm } from "@/components/TeaserForm";
import { PricingCards } from "@/components/PricingCards";
import { LaunchBanner } from "@/components/ProPrice";
import { env } from "@/lib/env";
import { JsonLd } from "@/components/JsonLd";
import { INDEPENDENCE, ONE_LINER, faqLd, organizationLd, pageMeta, abs, ORG_ID } from "@/lib/seo";
import { SUPPORT_EMAIL } from "@/lib/site";

export const metadata = pageMeta({
  title: "Free AI visibility check: who does ChatGPT recommend? · WhyThem",
  absoluteTitle: true,
  description:
    "See who ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews recommend instead of you, the pages they cite, and what to fix. Free 60-second check.",
  path: "/",
});

const ENGINES = ["ChatGPT", "Perplexity", "Gemini", "Claude", "Google AI Overviews"];

export default function Home() {
  return (
    <>
      {/* Hero */}
      <section id="check" className="mx-auto max-w-6xl px-5 pb-16 pt-16 sm:pt-24">
        <div className="max-w-3xl">
          <p className="eyebrow">AI search visibility report</p>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            See who ChatGPT recommends <span className="text-accent">instead of you.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">
            WhyThem is an independent AI search visibility tool. We ask ChatGPT, Perplexity, Gemini, Claude and Google&apos;s AI Overviews the questions your
            buyers ask, then show who they recommend instead of you, which pages they trust, and what to fix. Free check in about 60 seconds; full reports from
            $49, paid once.
          </p>
        </div>
        <div className="card mt-10 max-w-3xl p-5 shadow-sm">
          <TeaserForm />
        </div>
        <LaunchBanner className="mt-4 text-sm" />
        <p className="mt-3 text-sm text-muted">
          Want to see what you get first?{" "}
          <Link href="/sample" className="font-medium text-foreground underline underline-offset-4">
            See a sample report
          </Link>
        </p>
        <div className="mt-6 flex flex-wrap gap-2 text-xs text-muted">
          {ENGINES.map((e) => (
            <span key={e} className="rounded-full border border-line bg-white px-3 py-1">{e}</span>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Live answers with web search on, not training data. Paid reports show every raw answer, so you can check our numbers.</p>
        <p className="mt-1 text-xs text-muted">{INDEPENDENCE}</p>
      </section>

      {/* Problem */}
      <section className="border-y border-line/70 bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-3">
          <div className="md:col-span-1">
            <p className="eyebrow">Why it matters</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight">Your buyers stopped Googling first.</h2>
          </div>
          <div className="grid gap-6 sm:grid-cols-2 md:col-span-2">
            <Stat n="51%" text="of B2B software buyers now start their research in an AI chatbot more often than in Google." src="G2 AI Search Insight Report, 2026" href="https://learn.g2.com/g2-2026-ai-search-insight-report" />
            <Stat n="693%" text="more AI-referred visits to US retail sites in the 2025 holiday season than in 2024." src="Adobe Analytics, January 2026" href="https://news.adobe.com/news/2026/01/adobe-holiday-shopping-season" />
            <Stat n="<1%" text="of the time, ChatGPT and Google's AI gave the same list of brands twice for the same question. One manual check tells you almost nothing." src="SparkToro & Gumshoe, January 2026" href="https://sparktoro.com/blog/new-research-ais-are-highly-inconsistent-when-recommending-brands-or-products-marketers-should-take-care-when-tracking-ai-visibility/" />
            <Stat n="66%" text="of agencies say AI search optimization is the #1 new service clients are asking for." src="AgencyAnalytics 2026 benchmarks (494 agencies)" href="https://agencyanalytics.com/blog/agency-benchmarks-2026-ai-search" />
          </div>
        </div>
      </section>

      {/* What you get */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <p className="eyebrow">What&apos;s in the report</p>
        <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight">Not a score. A list of who&apos;s winning your buyers&apos; questions, and how to take them back.</h2>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Who AI recommends instead", "Share of voice for every competitor, per engine, with the exact quotes."],
            ["What AI says about you", "Verbatim descriptions, plus the facts it gets wrong (pricing, features, location)."],
            ["The pages AI reads", "Every listicle, Reddit thread and review site the engines cited, and which ones leave you out."],
            ["Technical blockers", "Are AI crawlers blocked? Is your content invisible without JavaScript? Plain-English checks."],
            ["A 30/60/90-day plan", "Fixes ranked by the strength of evidence behind them, not by what's easiest to sell."],
            ["Ready-to-paste fixes (Pro)", "Comparison page outline, a facts page, pitch emails to listicle authors and a 4-week content plan."],
            ["An action plan your team can run", "Every fix as a dated checklist. Share it on WhatsApp or LinkedIn, or add it to your calendar, Notion, Trello or Asana."],
            ["Proof it worked (Pro)", "A free re-run from day 7 to day 60: same questions, same engines, with a before/after comparison."],
            ["Every raw AI answer", "Read the exact answers and cited sources behind every number. Nothing is a black box."],
          ].map(([t, d]) => (
            <div key={t} className="card p-6">
              <h3 className="font-semibold">{t}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="border-y border-line/70 bg-white">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <h2 className="eyebrow">How it works</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-4">
            {[
              ["Enter your domain", "We read your site and work out your category, buyers and competitors."],
              ["Review the questions", "See the buyer questions we'll ask. Edit, add or remove any of them."],
              ["We ask 5 AI engines", "ChatGPT, Gemini and Perplexity up to 3 times per question, because answers change from run to run."],
              ["Get your report", "A hosted report you can share, and a fix plan. The full report is usually ready in about 10 minutes."],
            ].map(([t, d], i) => (
              <li key={t}>
                <span className="font-mono text-sm text-accent">0{i + 1}</span>
                <h3 className="mt-2 font-semibold">{t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12 rounded-2xl bg-stone-50 p-6 text-sm leading-relaxed text-muted">
            <strong className="text-foreground">Why we ask every question several times.</strong> Ask ChatGPT the same question twice and you&apos;ll often get
            different brands. In one study the same list came back less than 1% of the time. So we report how often you appear, with a confidence range, never a
            made-up &ldquo;rank&rdquo;. <Link href="/methodology" className="underline">Read the methodology</Link>.
          </div>
        </div>
      </section>

      {/* Founder note: honest proof for a new product (no fake reviews, counters or timers). */}
      <section className="mx-auto max-w-3xl px-5 pt-20">
        <figure className="card p-7">
          <h2 className="eyebrow">Why we built this</h2>
          <blockquote className="mt-3 space-y-3 text-[15px] leading-relaxed">
            <p>
              Founders kept pasting a single ChatGPT screenshot and either panicking or celebrating. One answer tells you almost nothing: ask again and you get a
              different list.
            </p>
            <p>
              So WhyThem asks the questions your buyers ask, many times, across the AI engines they use, and reports how <em>often</em> you&apos;re mentioned, not a
              made-up rank. Every number links to the raw AI answers behind it, so you can check our maths. And the fix plan is ranked by published evidence, not by what&apos;s
              easiest to sell you.
            </p>
            <p>It&apos;s a one-time report because most companies first need to know where they stand and what to fix, not another monthly dashboard.</p>
          </blockquote>
          <figcaption className="mt-4 text-sm text-muted">{env.FOUNDER_NAME}, WhyThem</figcaption>
        </figure>
      </section>

      {/* Pricing */}
      <section className="mx-auto max-w-6xl px-5 py-20" id="pricing">
        <p className="eyebrow">Pricing</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight">Pay once. No subscription.</h2>
        <div className="mt-10">
          <PricingCards />
        </div>
      </section>

      <JsonLd
        data={[
          organizationLd(SUPPORT_EMAIL),
          { "@type": "WebSite", "@id": `${abs("/")}#website`, name: "WhyThem", url: abs("/"), description: ONE_LINER, publisher: { "@id": ORG_ID }, inLanguage: "en" },
          faqLd(FAQ),
        ]}
      />

      {/* FAQ */}
      <section className="border-t border-line/70 bg-white">
        <div className="mx-auto max-w-3xl px-5 py-20">
          <h2 className="text-3xl font-semibold tracking-tight">Questions</h2>
          <div className="mt-8 divide-y divide-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="cursor-pointer list-none font-medium">{q}</summary>
                <p className="mt-3 text-sm leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
          <div className="card mt-12 p-6">
            <h3 className="text-xl font-semibold">Find out who&apos;s getting your recommendations.</h3>
            <div className="mt-4">
              <TeaserForm />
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
  ["How is this different from free AI graders?", "Many free graders give you a single score, sometimes from the model's training data. We ask the engines live with web search on, several times per question, name the competitors who win your buyers' questions, show the exact pages they cite and every raw answer, and give you a ranked fix plan."],
  ["Do you work with agencies?", "Yes: white-label reports under your own brand, from $39.90 a report (3 for $129, 10 for $399, 25 for $999), one free trial report, and a 30% referral programme for every agency account."],
  ["What if the report isn't useful?", "Reply within 7 days of purchase and we'll refund you in full, no questions asked. And if an engine fails during your run, we re-run it free."],
  ["How many times do you ask each question?", "On the Pro Report, ChatGPT, Gemini and Perplexity answer every question 3 times; Claude and Google AI Overviews answer once; live web-search answers cover your top 10 questions. The Snapshot asks ChatGPT and Gemini twice and the other engines once. The free check asks 5 questions once each on ChatGPT and Perplexity."],
  ["How precise are the numbers?", "Every mention rate comes with a 95% confidence range, because AI answers vary from run to run. The free check is a small sample and is labelled as one."],
  ["Which countries and languages do you cover?", "Every question is asked in English from a US location (Google AI Overviews are US results). If most of your buyers search in another country or language, your results there may differ. Email us before you buy and we'll tell you honestly whether a report is useful for you."],
  ["How is WhyThem different from Profound, Peec AI or Otterly?", "Those are monitoring tools: monthly subscriptions that track a set of prompts over time. WhyThem is a one-time report: where you stand today, who wins your buyers' questions, which pages the engines cite, and what to fix, for $49 to $149 with no subscription. If you need weekly tracking of hundreds of prompts, a monitoring tool fits better."],
  ["Which AI assistants don't you check?", "Microsoft Copilot, Meta AI, Grok and DeepSeek aren't included yet."],
  ["Do you store my data?", "Only what's needed to deliver your report: your email, domain and the AI answers we collected. See our privacy policy."],
];

function Stat({ n, text, src, href }: { n: string; text: string; src: string; href?: string }) {
  return (
    <div>
      <p className="text-4xl font-semibold tracking-tight">{n}</p>
      <p className="mt-2 text-sm leading-relaxed">{text}</p>
      <p className="mt-1 text-xs text-muted">{href ? <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">{src}</a> : src}</p>
    </div>
  );
}
