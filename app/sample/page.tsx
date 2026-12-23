import { pageMeta } from "@/lib/seo";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { io } from "next/cache";
import { toView } from "@/lib/view-load";
import { FullReport } from "@/components/report/FullReport";
import { dollars } from "@/lib/ladder";
import { getSlots } from "@/lib/slots";

export const metadata: Metadata = pageMeta({
  title: "Sample AI visibility report: a full Pro Report example",
  description:
    "A complete Pro Report example: AI visibility score, who ChatGPT, Perplexity, Gemini and Claude recommend instead, cited pages and a 30/60/90-day fix plan.",
  path: "/sample",
});

/** Shows the latest completed report created with source "sample" (create one with: SOURCE=sample node --conditions=react-server --import tsx scripts/smoke.ts <domain> pro). */
async function SampleInner() {
  await io();
  const slots = await getSlots();
  const db = await getDb();
  const [r] = await db
    .select()
    .from(schema.reports)
    .where(and(eq(schema.reports.source, "sample"), eq(schema.reports.status, "complete")))
    .orderBy(desc(schema.reports.completedAt))
    .limit(1);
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
  return (
    <div>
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
      <FullReport r={toView(r)} sample={{ proPrice: dollars(slots.pro.priceCents), checkoutHref: "/checkout?tier=pro" }} />
    </div>
  );
}

export default function Sample() {
  return (
    <Suspense fallback={<PageLoading />}>
      <SampleInner />
    </Suspense>
  );
}
