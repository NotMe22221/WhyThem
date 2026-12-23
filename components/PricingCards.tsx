import Link from "next/link";
import { LaunchNote, ProPrice } from "@/components/ProPrice";
import { GUARANTEE } from "@/lib/guarantee";

export function PricingCards({ domain, teaser }: { domain?: string; teaser?: { id: string; token: string } }) {
  const q = (tier: string) => {
    const p = new URLSearchParams({ tier });
    if (domain) p.set("domain", domain);
    if (teaser) {
      p.set("teaser", teaser.id);
      p.set("tt", teaser.token);
    }
    return `/checkout?${p}`;
  };
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card
        name="Snapshot"
        price="$49"
        tagline="Where you stand today."
        items={["30 buyer questions × 5 AI engines", "Competitor share of voice", "Map of the pages AI cites", "Technical checks", "30/60/90-day plan"]}
        href={q("snapshot")}
        cta="Get the Snapshot"
      />
      <Card
        featured
        name="Pro Report"
        price={<ProPrice />}
        note={<LaunchNote className="mt-1 text-xs font-medium text-accent" />}
        tagline="Everything you need to win the answer."
        items={[
          "50 buyer questions × 5 engines (ChatGPT, Gemini and Perplexity asked 3 times each)",
          "+ a 6th engine on your top 10 questions: live web-search answers",
          "Outreach list: the pages to get onto",
          "Fact-check of what AI says about you",
          "Fix kit: FAQ, comparison page, pitch emails",
          "One free re-run with before/after comparison",
        ]}
        href={q("pro")}
        cta="Get the Pro Report"
      />
      <Card
        name="Agencies"
        price="$129"
        priceNote="for 3 reports"
        tagline="White-label reports under your brand, from $39.90 per report."
        items={["Client reports with your logo and colours", "Free prospect checks for your outreach", "Client-ready share links", "10 for $399 · 25 + 5 Pro for $999", "Try one free on a prospect"]}
        href="/agencies"
        cta="See agency packs"
        guarantee={GUARANTEE.agency}
      />
      <p className="text-sm text-muted lg:col-span-3">
        AI monitoring tools are monthly subscriptions (Peec AI lists $95 to $495 a month,{" "}
        <a href="https://peec.ai/pricing" target="_blank" rel="noreferrer" className="underline underline-offset-2">
          December 2026
        </a>
        ). This is a one-time report: pay once, keep it. Every number links to the raw AI answers behind it. Secure payment by Stripe.{" "}
        <Link href="/sample" className="underline underline-offset-4">
          See a sample report
        </Link>
        .
      </p>
    </div>
  );
}

function Card(props: { guarantee?: string; name: string; price: React.ReactNode; priceNote?: string; note?: React.ReactNode; tagline: string; items: string[]; href: string; cta: string; featured?: boolean }) {
  return (
    <div className={`card flex flex-col p-7 ${props.featured ? "border-foreground ring-1 ring-foreground" : ""}`}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{props.name}</h3>
        {props.featured && <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-white">Recommended</span>}
      </div>
      <p className="mt-4 text-4xl font-semibold tracking-tight">
        {props.price}
        <span className="ml-1.5 text-sm font-normal text-muted">{props.priceNote ?? "one-time"}</span>
      </p>
      {props.note}
      <p className="mt-2 text-sm text-muted">{props.tagline}</p>
      <ul className="mt-6 flex-1 space-y-2.5 text-sm">
        {props.items.map((i) => (
          <li key={i} className="flex gap-2">
            <span className="text-accent">✓</span>
            {i}
          </li>
        ))}
      </ul>
      <Link href={props.href} className={`${props.featured ? "btn-primary" : "btn-ghost"} mt-7`}>
        {props.cta}
      </Link>
      <p className="mt-3 text-center text-xs text-muted">{props.guarantee ?? GUARANTEE.short}</p>
    </div>
  );
}
