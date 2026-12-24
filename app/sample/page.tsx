import { pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import Link from "next/link";
import { getSampleExtras, getSampleView } from "./sample-data";
import { FullReport } from "@/components/report/FullReport";
import { dollars } from "@/lib/ladder";
import { getSlots } from "@/lib/slots";
import { Suspense } from "react";
import { INDEPENDENCE } from "@/lib/seo";
import { withExampleLabel } from "./example-agency";

export const metadata: Metadata = pageMeta({
  title: "Sample AI visibility report: a full Pro Report example",
  description:
    "A complete Pro Report example: AI visibility score, who ChatGPT, Perplexity, Gemini and Claude recommend instead, cited pages and a 30/60/90-day fix plan.",
  path: "/sample",
});

/**
 * Shows the latest completed report created with source "sample" (create one from /admin, or with:
 * SOURCE=sample node --conditions=react-server --import tsx scripts/smoke.ts <domain> pro).
 * Both reads are cached, so the whole report is prerendered into the HTML: no loading skeleton, no
 * layout shift, readable without JavaScript.
 */
export default async function Sample(props: PageProps<"/sample">) {
  const [slots, r] = await Promise.all([getSlots(), getSampleView()]);
  if (!r) {
    const sections = [
      ["Executive scorecard", "Your 0–100 AI Visibility Score, mention rate per engine with a confidence range, and the 3 fixes to start with."],
      ["What AI says about you", "Verbatim quotes from each engine, plus a fact-check of what they get wrong (Pro)."],
      ["Who gets recommended instead", "Share of voice for you and every competitor, per engine, including brands you didn't know AI was recommending."],
      ["Question-by-question evidence", "Every buyer question, who won it, and how often each engine mentioned you."],
      ["Where AI gets its information", "The listicles, review sites, Reddit threads and videos AI cites, and which ones leave you out (your outreach list)."],
      ["Technical checks", "Whether AI crawlers can read your site, plus content that only loads with JavaScript."],
      ["Content gaps", "Comparison, alternatives, pricing and FAQ pages AI leans on, and whether you have them."],
      ["Fix kit (Pro)", "Ready-to-paste FAQ, comparison page outline, facts page and pitch emails."],
      ["30/60/90-day plan", "Every fix ranked by the strength of the evidence behind it."],
      ["Methodology", "Exactly how each engine was queried, when, and how the score is calculated."],
    ];
    return (
      <div className="mx-auto max-w-3xl px-5 py-16">
        <p className="eyebrow">What&apos;s in a report</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">10 sections. Every number traced back to a real AI answer.</h1>
        <p className="mt-3 text-muted">
          The fastest way to see it is on your own company: the free check takes about 60 seconds and shows your score, who AI recommends instead, and your top fixes.
        </p>
        <ol className="mt-8 space-y-3">
          {sections.map(([t, d], i) => (
            <li key={t} className="card flex gap-4 p-4">
              <span className="font-mono text-sm text-muted">{String(i + 1).padStart(2, "0")}</span>
              <span>
                <span className="font-medium">{t}</span>
                <span className="mt-1 block text-sm text-muted">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <Link href="/#check" className="btn-accent mt-8 inline-flex">
          Check my AI visibility, free
        </Link>
      </div>
    );
  }
  const extras = await getSampleExtras(r);
  return (
    <>
      {/* ?view=agency: the white-label version. Only this hole reads the URL, so /sample itself stays prerendered. */}
      <Suspense fallback={null}>
        <AgencyView searchParams={props.searchParams} />
      </Suspense>
      <div id="sample-default">
        <div className="no-print sticky top-[61px] z-20 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 bg-stone-900 px-5 py-2.5 text-sm text-white">
        <span>
          {r.demo ? "This is a sample Pro Report (demo data)" : "This is a real Pro Report"}
          {r.completedAt ? `, run on ${r.completedAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}` : ""}.
        </span>
        <span className="flex gap-2">
          <Link href="/#check" className="rounded-md border border-white/40 px-2.5 py-1 text-xs font-medium hover:bg-white/10">
            Free check
          </Link>
          <Link href="/checkout?tier=pro" className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-stone-900 hover:bg-stone-100">
            Get yours · {dollars(slots.pro.priceCents)}
          </Link>
        </span>
      </div>
      <FullReport r={r} sample={{ proPrice: dollars(slots.pro.priceCents), checkoutHref: "/checkout?tier=pro" }} answersHref={extras.answersHref} stats={extras.stats} />
      </div>
    </>
  );
}

/**
 * /sample?view=agency: the same sample report as an agency's client sees it, with the demo white label of a fictional
 * agency. Not indexed (canonical stays /sample). Hides the standard sample and WhyThem's site chrome, like a real
 * white-label report; the bar above it is ours and says what this is.
 */
async function AgencyView({ searchParams }: { searchParams: PageProps<"/sample">["searchParams"] }) {
  const sp = await searchParams;
  if (sp.view !== "agency") return null;
  const base = await getSampleView();
  if (!base) return null;
  const extras = await getSampleExtras(base);
  return (
    <>
      <meta name="robots" content="noindex, follow" />
      <style>{"#sample-default{display:none}"}</style>
      <div className="no-print sticky top-0 z-30 bg-stone-900 px-5 py-2.5 text-sm text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-4 gap-y-2">
          <span className="text-center">
            <strong className="font-semibold">Sample:</strong> how your clients see a white-label report. Your logo, colours and booking link go here.
          </span>
          <span className="flex flex-wrap justify-center gap-2">
            <a href="/sample/white-label.pdf" className="rounded-md border border-white/40 px-2.5 py-1 text-xs font-medium hover:bg-white/10">
              White-label PDF
            </a>
            <Link href="/agencies#packs" className="rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-stone-900 hover:bg-stone-100">
              Agency packs
            </Link>
          </span>
        </div>
        <p className="mx-auto mt-1 max-w-6xl text-center text-[11px] text-white/60">
          Example Agency is fictional. {r0(base)} {INDEPENDENCE}
        </p>
      </div>
      <FullReport r={withExampleLabel(base, "web")} stats={extras.stats} />
    </>
  );
}

const r0 = (r: { demo: boolean }) => (r.demo ? "The answers are demo data." : "The data is a real Pro Report.");
