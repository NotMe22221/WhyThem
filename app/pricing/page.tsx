import type { Metadata } from "next";
import Link from "next/link";
import { LicenseCards, PricingCards } from "@/components/PricingCards";
import { CompareTable } from "@/components/marketing/CompareTable";
import { CheckIcon, ChevronDownIcon, RefreshIcon, ShieldIcon, WrenchIcon } from "@/components/ui/icons";
import { GUARANTEE } from "@/lib/guarantee";
import { LICENSE_REFUND_DAYS, OFFER } from "@/lib/offer-copy";
import { JsonLd } from "@/components/JsonLd";
import { getLaunchDeal, promo } from "@/lib/promos";
import { getSlots } from "@/lib/slots";
import { dollars, LADDER, slotLine, type Slots } from "@/lib/ladder";
import { Price } from "@/components/SlotPrice";
import { PriceLadder } from "@/components/PriceLadder";
import { ActivityLine } from "@/components/ActivityLine";
import { DealBanner } from "@/components/PhDeal";
import { whoAnswer } from "@/components/marketing/founder";
import { INDEPENDENCE, ONE_LINER, abs, breadcrumbLd, faqLd, offersLd, pageMeta, ORG_ID } from "@/lib/seo";

const priceList = (s: Slots) =>
  `Snapshot ${dollars(s.snapshot.priceCents)}, Pro Report ${dollars(s.pro.priceCents)}, done-for-you ${dollars(s.dfy.priceCents)}`;

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSlots();
  return pageMeta({
    title: `Pricing: one-time AI visibility report from ${dollars(s.snapshot.priceCents)}`,
    description: `One-time AI search visibility (GEO/AEO) reports: ${priceList(s)}. Free check $0. Multi-report licenses. +$30 after every 10 reports sold. No subscription, 7-day money-back guarantee.`,
    path: "/pricing",
  });
}

const PRICING_FAQ: [string, string][] = [
  ["Why do prices go up?", "Early-buyer pricing: the Pro Report and done-for-you start low and go up $30 after every 10 reports sold, up to $500; the Snapshot rises with its own sales and always stays at least $30 below the Pro Report. The counter only moves on real paid orders (every one counts, including orders at a held price or with a code; a license counts as its number of reports), and you always pay the price shown at checkout. The earlier you buy, the less you pay."],
  [
    "How do price holds and launch codes work?",
    "Prices rise $30 after every 10 reports sold in real paid orders; a free check with your email holds that day's Snapshot and Pro prices for you for 48 hours (never extended; if a price rises after it runs out, we may email you once, within two days of the rise, with one more 48-hour hold at the prices from just before it), and a launch code works only until the expiry shown with it and while its uses last, both enforced by Stripe.",
  ],
  ["Is there a subscription?", "No. Every report is a one-time payment. You keep the report, and the Pro Report includes one free re-run between day 7 and day 60 so you can see what changed."],
  ["What's the difference between the Snapshot and the Pro Report?", "The Snapshot asks 30 buyer questions across 5 AI engines and gives you competitor share of voice, the pages AI cites, technical checks and a 30/60/90-day plan. The Pro Report asks 50 questions, with ChatGPT, Gemini and Perplexity answering each one 3 times, adds live web-search answers, an outreach list of the pages to get onto with drafted pitches, a fact-check of what AI says about you, a fix kit and a free re-run."],
  ["Can I check again after my re-run?", "Yes. From 7 days after any paid report or re-run, you can run it again for $39: the same questions and competitors, compared with your newest run, with clear changes marked apart from normal variation. You can also get one free by giving a friend 20% off their first report."],
  [
    "What is a license?",
    `One payment for several reports: a Pro license with 5 reports (priced at 4 Pro Reports), a Pro license with 20 reports (priced at 15) or a Snapshot license with 10 reports (priced at 8). The price follows today's early-buyer price, so buying a license locks it in for every report on it. You get a key that never expires while WhyThem operates and works on any website; share it with your team or a client. Licenses can't be combined with codes, friend discounts or price holds, and unused reports are refundable within ${LICENSE_REFUND_DAYS} days of purchase (reports already run aren't, so the 7-day guarantee for single reports doesn't apply to them).`,
  ],
  ["Can I upgrade from the Snapshot to Pro later?", "Yes. What you paid for the Snapshot counts toward the Pro Report for the same company."],
  ["What if the report isn't useful?", "Email us within 7 days of purchase for a full refund, no questions asked."],
  ["Who's behind WhyThem?", whoAnswer()],
  ["Do you offer agency pricing?", "Yes: white-label reports in packs of 3 for $129, 10 for $399 or 25 for $999, with one free trial report per agency."],
];

async function PricingJsonLd() {
  const s = await getSlots();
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
          offers: offersLd(s),
          manufacturer: { "@id": ORG_ID },
        },
        faqLd(PRICING_FAQ),
        breadcrumbLd([["Home", "/"], ["Pricing", "/pricing"]]),
      ]}
    />
  );
}

/** The launch deal for visitors from Product Hunt, only while Stripe accepts the code (components/PhDeal). */
async function PricingDeal() {
  return <DealBanner deal={await getLaunchDeal()} />;
}

async function AnswerFirst() {
  const s = await getSlots();
  const pro = slotLine(s.pro);
  return (
    <>
      <p className="mt-5 max-w-[62ch] text-lg leading-relaxed text-muted">
        WhyThem&apos;s AI search visibility (GEO/AEO) reports are paid once, with no subscription. Right now: {priceList(s)}. The 60-second check is free, agencies buy white-label reports in packs of 3 for $129, 10 for
        $399 or 25 for $999, and Snapshot and Pro reports have a 7-day money-back guarantee.
      </p>
      <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-muted">
        <strong className="font-medium text-foreground">Early-buyer pricing.</strong> Prices start low and go up $
        {LADDER.STEP_CENTS / 100} after every {LADDER.PER_SLOT} reports sold of that kind, up to ${LADDER.MAX_CENTS / 100} (the Snapshot always stays at least $30 below the Pro Report). Only real paid orders move the price
        {pro ? ` (Pro Report: ${pro})` : ""}. You pay the price shown when you check out.
      </p>
    </>
  );
}

export default function Pricing() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-12 pb-20 sm:pt-16">
      <header className="max-w-3xl">
        <p className="kicker">Pricing</p>
        <h1 className="mt-3 text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">One report. One price. No subscription.</h1>
        <AnswerFirst />
        <p className="mt-4 max-w-[62ch] leading-relaxed text-muted">
          AI-search audits from agencies often cost hundreds to thousands of dollars, and monitoring tools charge every month to watch a number. Most companies first need
          to know where they stand and what to fix. That&apos;s what this is: live answers from 5 AI engines (plus live web answers on Pro), a ranked fix plan, and on Pro a free re-run to
          see what changed.
        </p>
        <p className="mt-5 text-sm text-muted">
          Not sure yet?{" "}
          <Link href="/#check" className="btn-link">
            Run the free check first
          </Link>{" "}
          (about 60 seconds).
        </p>
      </header>

      <div className="mt-10 space-y-4">
        <ActivityLine />
        <PricingDeal />
        <PriceLadder />
      </div>

      <div className="mt-8">
        <h2 className="sr-only">Plans</h2>
        <PricingCards />
      </div>

      <div className="mt-10">
        <LicenseCards />
      </div>

      <section className="mt-24" aria-labelledby="compare-h">
        <h2 id="compare-h" className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Snapshot or Pro Report?
        </h2>
        <p className="mt-3 max-w-[62ch] leading-relaxed text-muted">
          The Snapshot tells you where you stand. The Pro Report asks more questions, more times, and hands you the fixes ready to use.
        </p>
        <div className="mt-8">
          <CompareTable />
        </div>
      </section>

      <section id="done-for-you" className="mt-24 scroll-mt-24 overflow-hidden rounded-2xl bg-foreground text-white" aria-labelledby="dfy-h">
        <div className="grid gap-10 p-7 sm:p-10 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-5">
            <p className="text-sm font-medium text-teal-300">Done-for-you</p>
            <h2 id="dfy-h" className="mt-2 text-3xl leading-tight font-semibold tracking-tight">
              Rather we fix it for you? <Price tier="dfy" />.
            </h2>
            <p className="mt-3 leading-relaxed text-stone-300">The Pro Report, plus the work it recommends, delivered within 7 days.</p>
            <a href="/checkout?tier=pro&dfy=1" className="btn mt-7 bg-white text-foreground hover:bg-stone-200">
              Get done-for-you
            </a>
            <p className="mt-4 text-sm text-stone-400">{GUARANTEE.dfy}</p>
          </div>
          <ul className="space-y-4 text-[15px] leading-snug lg:col-span-7 lg:border-l lg:border-white/10 lg:pl-14">
            {[
              `The full Pro Report: ${OFFER.pro}`,
              "Your comparison page and FAQ page, written from your own facts and ready to publish",
              "Personalised pitches to the editors of the top 5 pages AI cites in your category, with a follow-up",
              "A recorded walkthrough of your results and what to do next",
              "The free re-run between day 7 and day 60, so you can see what changed",
            ].map((i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-0.5 text-teal-300">
                  <CheckIcon />
                </span>
                {i}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mt-24" aria-label="Add-ons and guarantees">
        <dl className="grid gap-8 border-y border-line py-10 md:grid-cols-3 md:gap-10">
          {[
            [<RefreshIcon key="i" size={18} />, "Re-runs: $39", "Add one to a Snapshot at checkout (included free with Pro), or buy another from your report any time after day 7: same questions, same engines, compared with your newest run."],
            [<WrenchIcon key="i" size={18} />, "Engine failed? Free re-run.", "If an engine is unavailable during your run, we re-run it at no charge."],
            [<ShieldIcon key="i" size={18} />, "7-day money-back guarantee", GUARANTEE.long],
          ].map(([icon, t, d], i) => (
            <div key={i}>
              <dt className="flex items-center gap-2.5 font-semibold">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent-soft text-accent-ink">{icon}</span>
                {t}
              </dt>
              <dd className="mt-3 text-[15px] leading-relaxed text-muted">{d}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-24 grid gap-10 lg:grid-cols-12" aria-labelledby="pfaq-h">
        <h2 id="pfaq-h" className="text-2xl font-semibold tracking-tight sm:text-3xl lg:col-span-4">
          Pricing questions
        </h2>
        <div className="divide-y divide-line border-y border-line lg:col-span-8">
          {PRICING_FAQ.map(([q, a]) => (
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
      <PricingJsonLd />
      <script
        type="text/plain"
        id="psst"
        dangerouslySetInnerHTML={{ __html: `psst. You read page source. ${promo("SOURCECODE20").code} takes $20 off any order over $40.` }}
      />
    </div>
  );
}
