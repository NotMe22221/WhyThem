import type { Metadata } from "next";
import { PricingCards } from "@/components/PricingCards";

export const metadata: Metadata = {
  title: "Pricing: one-time AI visibility reports",
  description: "One-time AI search visibility reports. Snapshot $49, Pro $149 ($99 launch price until Jan 15), agency packs from $499. No subscription.",
};

export default function Pricing() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-16">
      <p className="eyebrow">Pricing</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">One report. One price. No subscription.</h1>
      <p className="mt-3 max-w-2xl text-muted">
        AI-search audits from agencies often cost hundreds to thousands of dollars, and monitoring tools charge every month to watch a number. Most companies first need to
        know where they stand and what to fix. That&apos;s what this is: live answers from 6 AI engines, a ranked fix plan, and a free re-run to prove it worked.
      </p>
      <div className="mt-10">
        <h2 className="sr-only">Plans</h2>
        <PricingCards />
      </div>
      <div className="mt-12 grid gap-4 md:grid-cols-3">
        {[
          ["Re-run in 30 days — $39", "Add at checkout. Same questions, same engines, before/after comparison."],
          ["Engine failed? Free re-run.", "If an engine is unavailable during your run, we re-run it at no charge."],
          ["7-day guarantee", "If the report doesn't include what's listed, full refund."],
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
