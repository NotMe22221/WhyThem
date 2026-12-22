import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { listLeaderboards } from "@/lib/leaderboards";
import { PageLoading } from "@/components/PageLoading";

export const metadata: Metadata = {
  title: "AI leaderboards: who ChatGPT, Gemini & Perplexity recommend, by category",
  description: "Monthly, transparent leaderboards of the brands AI assistants recommend in each category, with the pages they cite and every question asked.",
};

async function IndexInner() {
  await io();
  const rows = await listLeaderboards(true);
  return (
    <div className="mx-auto max-w-4xl px-5 py-16">
      <p className="eyebrow">AI leaderboards</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">Who AI recommends, by category</h1>
      <p className="mt-3 max-w-2xl text-muted">
        We ask ChatGPT, Gemini, Perplexity, Claude and Google&apos;s AI Overviews the questions buyers ask, live, several times each, and publish who they recommend, the pages they
        cite, and every question asked.
      </p>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2">
        {rows.map((r) => (
          <li key={r.slug}>
            <Link href={`/ai-leaderboard/${r.slug}`} className="card block p-5 hover:border-foreground">
              <p className="font-medium">{r.category}</p>
              <p className="mt-1 text-xs text-muted">Updated {r.updatedAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p>
            </Link>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-muted">The first leaderboards are coming soon.</li>}
      </ul>
    </div>
  );
}

export default function LeaderboardIndex() {
  return (
    <Suspense fallback={<PageLoading />}>
      <IndexInner />
    </Suspense>
  );
}
