import Link from "next/link";
import { TeaserForm } from "@/components/TeaserForm";
import { PricingCards } from "@/components/PricingCards";
import { LaunchBanner } from "@/components/ProPrice";
import { env } from "@/lib/env";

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
            We ask ChatGPT, Perplexity, Gemini, Claude and Google&apos;s AI Overviews the questions your buyers ask, then show who they recommend, which pages
            they trust, and what to fix. Free check in about 60 seconds.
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
        <p className="mt-2 text-xs text-muted">Live answers with web search on, not training data. Every answer is saved so you can check it.</p>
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
            <Stat n="693%" text="growth in AI-referred traffic to US retail sites last holiday season, converting 31% better than other traffic." src="Adobe, 2026" />
            <Stat n="<1%" text="chance that an AI assistant gives the same list of brands twice. One manual check tells you almost nothing." src="SparkToro / Gumshoe study" />
            <Stat n="66%" text="of agencies say AI search is the #1 new service clients are asking for." src="AgencyAnalytics 2026 benchmarks" />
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
          <p className="eyebrow">How it works</p>
          <ol className="mt-8 grid gap-6 md:grid-cols-4">
            {[
              ["Enter your domain", "We read your site and work out your category, buyers and competitors."],
              ["Review the questions", "See the buyer questions we'll ask. Edit, add or remove any of them."],
              ["We ask 5 AI engines", "Each question, several times per engine, because answers change from run to run."],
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
          <p className="eyebrow">Why we built this</p>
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
