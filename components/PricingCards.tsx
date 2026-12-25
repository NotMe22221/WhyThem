import Link from "next/link";
import { Price, SlotNote } from "@/components/SlotPrice";
import { GUARANTEE } from "@/lib/guarantee";
import { OFFER, PROOF } from "@/lib/offer-copy";
import { ArrowRightIcon, CheckIcon, LockIcon } from "@/components/ui/icons";
import { dollars } from "@/lib/ladder";

export function PricingCards({ domain, teaser, held }: { domain?: string; teaser?: { id: string; token: string }; held?: { snapshot: number; pro: number } | null }) {
  const q = (tier: string, extra?: Record<string, string>) => {
    const p = new URLSearchParams({ tier, ...extra });
    if (domain) p.set("domain", domain);
    if (teaser) {
      p.set("teaser", teaser.id);
      p.set("tt", teaser.token);
    }
    return `/checkout?${p}`;
  };
  return (
    <div>
      <div className="grid gap-4 lg:grid-cols-3 lg:items-stretch">
        <Card
          name="Snapshot"
          price={held ? dollars(held.snapshot) : <Price tier="snapshot" />}
          note={held ? <p className="mt-1.5 text-[13px] font-medium text-accent">Your held price</p> : <SlotNote tier="snapshot" className="mt-1.5 text-[13px] font-medium text-accent" />}
          tagline="Where you stand today."
          items={[OFFER.snapshot, "Competitor share of voice", "Map of the pages AI cites", "Technical checks", "30/60/90-day plan"]}
          href={q("snapshot")}
          cta="Get the Snapshot"
        />
        <Card
          featured
          name="Pro Report"
          price={held ? dollars(held.pro) : <Price tier="pro" />}
          note={held ? <p className="mt-1.5 text-[13px] font-medium text-accent">Your held price</p> : <SlotNote tier="pro" className="mt-1.5 text-[13px] font-medium text-accent" />}
          tagline="Everything you need to win the answer."
          items={[
            OFFER.pro,
            "Outreach list: the pages to get onto",
            "Fact-check of what AI says about you",
            "Fix kit: FAQ, comparison page, pitch emails",
            "One free re-run with before/after comparison",
          ]}
          href={q("pro")}
          cta="Get the Pro Report"
        />
        <Card
          name="Done-for-you"
          price={<Price tier="dfy" />}
          note={<SlotNote tier="dfy" className="mt-1.5 text-[13px] font-medium text-accent" />}
          tagline="The Pro Report, plus we do the work it recommends."
          items={[
            "Everything in the Pro Report",
            "Your comparison page and FAQ page, written and ready to publish",
            "Pitches to the editors of the top 5 pages AI cites",
            "A recorded walkthrough of your results",
            "Delivered within 7 days",
          ]}
          href={q("pro", { dfy: "1" })}
          cta="Get done-for-you"
          guarantee={GUARANTEE.dfy}
        />
      </div>
      <div className="mt-6 flex flex-col gap-4 border-t border-line pt-6 text-sm text-muted lg:flex-row lg:items-start lg:justify-between lg:gap-10">
        <p className="max-w-3xl leading-relaxed">
          AI monitoring tools are monthly subscriptions (Peec AI lists $95 to $495 a month,{" "}
          <a href="https://peec.ai/pricing" target="_blank" rel="noreferrer" className="underline decoration-line-strong underline-offset-2 hover:text-foreground">
            December 2026
          </a>
          ). This is a one-time report: pay once, keep it. {PROOF.long}{" "}
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <LockIcon size={13} />
            Secure payment by Stripe.
          </span>{" "}
          <Link href="/sample" className="btn-link">
            See a sample report
          </Link>
        </p>
        <p className="shrink-0 leading-relaxed lg:text-right">
          <span className="font-medium text-foreground">Agency?</span> White-label reports from $39.90 each.
          <br className="hidden lg:block" />{" "}
          <Link href="/agencies" className="btn-link">
            See agency packs <ArrowRightIcon size={14} />
          </Link>
        </p>
      </div>
    </div>
  );
}

function Card(props: { guarantee?: string; name: string; price: React.ReactNode; note?: React.ReactNode; tagline: string; items: string[]; href: string; cta: string; featured?: boolean }) {
  return (
    <div
      className={`relative flex flex-col rounded-xl border bg-white p-6 sm:p-7 ${
        props.featured ? "order-first border-foreground shadow-[0_12px_32px_-16px_rgba(20,22,26,0.28)] ring-1 ring-foreground lg:order-none" : "border-line shadow-[0_1px_2px_rgba(20,22,26,0.04)]"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[17px] font-semibold">{props.name}</h3>
        {props.featured && <span className="badge-solid">Recommended</span>}
      </div>
      <p className="mt-4 text-[2.5rem] leading-none font-semibold tracking-tight tabular-nums">
        {props.price}
        <span className="ml-1.5 text-sm font-normal tracking-normal text-muted">one-time</span>
      </p>
      {props.note}
      <p className="mt-3 text-[15px] text-muted">{props.tagline}</p>
      <ul className="mt-6 flex-1 space-y-3 border-t border-line pt-6 text-[15px] leading-snug">
        {props.items.map((i) => (
          <li key={i} className="flex gap-2.5">
            <span className="mt-0.5 text-accent">
              <CheckIcon />
            </span>
            {i}
          </li>
        ))}
      </ul>
      <Link href={props.href} className={`${props.featured ? "btn-primary" : "btn-ghost"} mt-8 w-full`}>
        {props.cta}
      </Link>
      <p className="mt-3 text-center text-xs leading-relaxed text-muted">{props.guarantee ?? GUARANTEE.short}</p>
    </div>
  );
}
