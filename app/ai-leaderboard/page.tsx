import { pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import Link from "next/link";
import { publishedBoards } from "@/lib/leaderboards";

const META = pageMeta({
  title: "AI leaderboards: who AI assistants recommend in each category",
  description:
    "Leaderboards of the brands ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews recommend in each category, with every question asked and every page cited.",
  path: "/ai-leaderboard",
});

/** The index is kept out of search results until the first board is published. */
export async function generateMetadata(): Promise<Metadata> {
  const boards = await publishedBoards();
  return boards.length ? META : { ...META, robots: { index: false, follow: true } };
}

/** Prerendered from the cached board list; refreshed when a board is saved or a leaderboard report completes. */
export default async function LeaderboardIndex() {
  const rows = await publishedBoards();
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
              <p className="mt-1 text-xs text-muted">Updated {new Date(r.updatedAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</p>
            </Link>
          </li>
        ))}
        {!rows.length && <li className="text-sm text-muted">The first leaderboards are coming soon.</li>}
      </ul>
    </div>
  );
}
