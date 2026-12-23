import type { Metadata } from "next";
import { PricingCards } from "@/components/PricingCards";
import { GUARANTEE } from "@/lib/guarantee";
import { JsonLd } from "@/components/JsonLd";
import { cachedNow } from "@/lib/clock";
import { LAUNCH, PRO_LIST_CENTS, dollars, launchActive } from "@/lib/pricing";
import { INDEPENDENCE, ONE_LINER, abs, breadcrumbLd, faqLd, offersLd, pageMeta, ORG_ID } from "@/lib/seo";

function proLine(now: number) {
  return launchActive(now) ? `Pro Report ${dollars(LAUNCH.proCents)} until ${LAUNCH.label} (then ${dollars(PRO_LIST_CENTS)})` : `Pro Report ${dollars(PRO_LIST_CENTS)}`;
}

export async function generateMetadata(): Promise<Metadata> {
  const now = await cachedNow();
  return pageMeta({
    title: "Pricing: one-time AI visibility report from $49",
    description: `Free check $0. Snapshot $49. ${proLine(now)}. Done-for-you $490. Pay once, no subscription, 7-day money-back guarantee.`,
    path: "/pricing",
  });
}

const PRICING_FAQ: [string, string][] = [
  ["Is there a subscription?", "No. Every report is a one-time payment. You keep the report, and the Pro Report includes one free re-run between day 7 and day 60 so you can see what changed."],
  ["What's the difference between the Snapshot and the Pro Report?", "The Snapshot ($49) asks 30 buyer questions across 5 AI engines and gives you competitor share of voice, the pages AI cites, technical checks and a 30/60/90-day plan. The Pro Report asks 50 questions, with ChatGPT, Gemini and Perplexity answering each one 3 times, adds live web-search answers, an outreach list of the pages to get onto with drafted pitches, a fact-check of what AI says about you, a fix kit and a free re-run."],
  ["Can I upgrade from the Snapshot to Pro later?", "Yes. The $49 you paid for the Snapshot counts toward the Pro Report for the same company."],
  ["What if the report isn't useful?", "Email us within 7 days of purchase for a full refund, no questions asked."],
  ["Do you offer agency pricing?", "Yes: white-label reports in packs of 3 for $129, 10 for $399 or 25 for $999, with one free trial report per agency."],
];

async function PricingJsonLd() {
  const now = await cachedNow();
  return (
    <JsonLd
      data={[
        {
          "@type": "Product",
          "@id": `${abs("/pricing")}#product`,
          name: "WhyThem AI search visibility report",
          description: `${ONE_LINER} ${INDEPENDENCE}`,
          brand: { "@type": "Brand", name: "WhyThem" },
          image: abs("/logo-512.png"),
          url: abs("/pricing"),
          offers: offersLd(now),
          manufacturer: { "@id": ORG_ID },
        },
        faqLd(PRICING_FAQ),
        breadcrumbLd([["Home", "/"], ["Pricing", "/pricing"]]),
      ]}
    />
  );
}

async function AnswerFirst() {
  const now = await cachedNow();
  return (
    <p className="mt-3 max-w-2xl text-muted">
      WhyThem reports are paid once: the Snapshot costs $49 and the {proLine(now)}. The 60-second check is free, agencies buy
      white-label reports in packs of 3 for $129, 10 for $399 or 25 for $999, and Snapshot and Pro reports have a 7-day money-back guarantee.
    </p>
  );
}

export default function Pricing() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-16">
      <p className="eyebrow">Pricing</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">One report. One price. No subscription.</h1>
      <AnswerFirst />
      <p className="mt-3 max-w-2xl text-muted">
        AI-search audits from agencies often cost hundreds to thousands of dollars, and monitoring tools charge every month to watch a number. Most companies first need to
        know where they stand and what to fix. That&apos;s what this is: live answers from 5 AI engines (6 on Pro), a ranked fix plan, and on Pro a free re-run to prove it worked.
      </p>
      <div className="mt-10">
        <h2 className="sr-only">Plans</h2>
        <PricingCards />
      </div>
      <section id="done-for-you" className="card mt-12 scroll-mt-24 p-7">
        <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
          <div className="max-w-2xl">
            <p className="eyebrow">Done-for-you</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight">Rather we fix it for you? $490.</h2>
            <p className="mt-2 text-sm text-muted">The Pro Report, plus the work it recommends, delivered within 7 days:</p>
            <ul className="mt-4 space-y-2 text-sm">
              {[
                "The full Pro Report (50 questions on 6 engines; ChatGPT, Gemini and Perplexity asked 3 times each)",
                "Your comparison page and FAQ page, written from your own facts and ready to publish",
                "Personalised pitches to the editors of the top 5 pages AI cites in your category, with a follow-up",
                "A recorded walkthrough of your results and what to do next",
                "The free re-run between day 7 and day 60, so you can see what changed",
              ].map((i) => (
                <li key={i} className="flex gap-2">
                  <span className="text-accent">✓</span>
                  {i}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-muted">We take on up to 5 done-for-you clients a week. Full refund if we don&apos;t deliver within 7 days.</p>
          </div>
          <a href="/checkout?tier=pro&dfy=1" className="btn-primary shrink-0">
            Get done-for-you
          </a>
        </div>
      </section>
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {[
          ["Snapshot re-run — $39", "Add at checkout. Run it any time from day 7 to day 60: same questions, same engines, before/after comparison. Included free with Pro."],
          ["Engine failed? Free re-run.", "If an engine is unavailable during your run, we re-run it at no charge."],
          ["7-day money-back guarantee", GUARANTEE.long],
        ].map(([t, d]) => (
          <div key={t} className="card p-5">
            <p className="font-medium">{t}</p>
            <p className="mt-2 text-sm text-muted">{d}</p>
          </div>
        ))}
      </div>
      <section className="mx-auto mt-16 max-w-3xl">
        <h2 className="text-2xl font-semibold tracking-tight">Pricing questions</h2>
        <div className="mt-6 divide-y divide-line">
          {PRICING_FAQ.map(([q, a]) => (
            <details key={q} className="py-4">
              <summary className="cursor-pointer list-none font-medium">{q}</summary>
              <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
            </details>
          ))}
        </div>
      </section>
      <PricingJsonLd />
    </div>
  );
}
