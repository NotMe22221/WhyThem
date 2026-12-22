import type { Metadata } from "next";
import { PricingCards } from "@/components/PricingCards";
import { GUARANTEE } from "@/lib/guarantee";

export const metadata: Metadata = {
  title: "Pricing: one-time AI visibility reports",
  description: "One-time AI search visibility reports. Snapshot $49, Pro $149 ($99 launch price until Jan 15), agency packs from $129. No subscription.",
};

export default function Pricing() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-16">
      <p className="eyebrow">Pricing</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">One report. One price. No subscription.</h1>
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
                "The full Pro Report (50 questions, 6 engines, 3 runs each)",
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
    </div>
  );
}
