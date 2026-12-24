import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBoardPublic, getLeaderboard, publishedBoards, rankRows, type BoardSnapshot } from "@/lib/leaderboards";
import { isAdmin } from "@/lib/session";
import { appUrl } from "@/lib/env";
import { engineLabel, engineShort } from "@/components/report/parts";
import { PageLoading } from "@/components/PageLoading";
import { ShareBar } from "@/components/ShareBar";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import type { StoredMetrics } from "@/lib/view";

const pct = (x: number) => `${Math.round(x * 100)}%`;
const monthYear = (d: Date) => d.toLocaleDateString("en-US", { month: "long", year: "numeric" });

/** Returned when no board is published yet: an empty list is a build error under Cache Components. */
const PLACEHOLDER = "__none__";

/** Published boards are prerendered at build; boards published later render on first visit and are then cached. */
export async function generateStaticParams() {
  const boards = await publishedBoards();
  return boards.length ? boards.map((b) => ({ slug: b.slug })) : [{ slug: PLACEHOLDER }];
}

export async function generateMetadata(props: PageProps<"/ai-leaderboard/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const b = slug === PLACEHOLDER ? null : await getBoardPublic(slug);
  if (b?.status !== "published" || !b.data?.report.completedAt) return { title: "AI leaderboard", robots: { index: false } };
  const { lb, report } = b.data;
  const when = monthYear(report.completedAt!);
  return {
    title: `Who AI recommends for ${lb.category} (${when})`,
    description: `Which ${lb.category} brands ChatGPT, Gemini, Perplexity, Claude and Google AI Overviews recommend, how often, and the pages they cite. Live answers, ${when}.`,
    alternates: { canonical: `${appUrl}/ai-leaderboard/${slug}` },
  };
}

export default async function LeaderboardPage(props: PageProps<"/ai-leaderboard/[slug]">) {
  const { slug } = await props.params;
  if (slug === PLACEHOLDER) notFound();
  // Cached read, outside Suspense: unknown slugs get a real 404 status, and published boards are in the HTML.
  const b = await getBoardPublic(slug);
  if (b.status === "none") notFound();
  if (b.status === "draft") {
    return (
      <Suspense fallback={<PageLoading />}>
        <DraftPreview slug={slug} />
      </Suspense>
    );
  }
  if (!b.data) return <Building status="running" />;
  return <Board slug={slug} published {...b.data} />;
}

/** Unpublished boards: admins only (reads the admin cookie, so it renders per request). */
async function DraftPreview({ slug }: { slug: string }) {
  if (!(await isAdmin())) notFound();
  const d = await getLeaderboard(slug);
  if (!d) notFound();
  const { lb, report: r, prev, prompts } = d;
  if (!r || r.status !== "complete" || !r.metrics) return <Building status={r?.status ?? "not started"} />;
  return <Board slug={slug} published={false} lb={lb} report={r} prev={prev} prompts={prompts} />;
}

function Building({ status }: { status: string }) {
  return <div className="mx-auto max-w-3xl px-5 py-24 text-center text-muted">This leaderboard is still being built ({status}).</div>;
}

function Board({ slug, published, lb, report: r, prev, prompts }: BoardSnapshot & { slug: string; published: boolean }) {
  const m = r.metrics as StoredMetrics;
  const rows = rankRows(r, prev);
  const engines = m.usableEngines;
  const when = monthYear(r.completedAt ?? r.createdAt);
  const answers = m.overall.answersTotal;
  const url = `${appUrl}/ai-leaderboard/${slug}`;
  const leader = rows[0];
  const sources = (m.sources.topUrls ?? []).filter((u) => u.type !== "competitor" && u.type !== "own").slice(0, 12);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: `Who AI recommends for ${lb.category} (${when})`,
        dateModified: (r.completedAt ?? r.createdAt).toISOString(),
        author: { "@type": "Organization", name: "WhyThem" },
      },
      {
        "@type": "ItemList",
        name: `${lb.category}: brands most recommended by AI assistants`,
        itemListElement: rows.slice(0, 10).map((x) => ({ "@type": "ListItem", position: x.rank, name: x.name })),
      },
    ],
  };

  return (
    <article className="mx-auto max-w-5xl px-5 py-12">
      {/* Escape "<" so a brand name can never close the script tag. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {!published && <p className="mb-6 rounded-lg bg-amber-100 p-3 text-sm text-amber-900">Preview: not published (only admins can see this page).</p>}
      <p className="eyebrow">
        <Link href="/ai-leaderboard" className="hover:underline">
          AI leaderboards
        </Link>{" "}
        · {when}
      </p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight">Who AI recommends for {lb.category}</h1>
      <p className="mt-3 max-w-3xl text-muted">
        We asked {engines.map(engineLabel).join(", ")} {prompts.length} questions buyers ask about {lb.category}, live, several times each: {answers} answers in total.{" "}
        {leader && (
          <>
            <b className="text-foreground">{leader.name}</b> came up in {pct(leader.share)} of answers.
          </>
        )}
      </p>
      <ShareBar className="mt-5" url={url} title={`Who AI recommends for ${lb.category}`} text={`Who ChatGPT, Gemini & Perplexity recommend for ${lb.category} (${when}):`} />

      <div className="card mt-8 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Brands ranked by share of AI answers that mention them</caption>
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="p-3">#</th>
              <th className="p-3">Brand</th>
              <th className="p-3">Share of AI answers</th>
              {prev && <th className="p-3">Change</th>}
              {engines.map((e) => (
                <th key={e} className="p-3 text-center">
                  {engineShort(e)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 25).map((x) => (
              <tr key={x.key} className="border-b border-line/60 last:border-0">
                <td className="p-3 font-mono text-muted">{x.rank}</td>
                <td className="p-3 font-medium">
                  {x.name}
                  {x.domain && <span className="ml-2 text-xs font-normal text-muted">{x.domain}</span>}
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-stone-100">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(x.share * 100)}%` }} />
                    </div>
                    <span>{pct(x.share)}</span>
                  </div>
                </td>
                {prev && <td className={`p-3 text-xs ${x.change == null ? "text-muted" : x.change > 0 ? "text-emerald-700" : x.change < 0 ? "text-red-700" : "text-muted"}`}>{x.change == null ? "new" : `${x.change > 0 ? "+" : ""}${x.change} pts`}</td>}
                {engines.map((e) => (
                  <td key={e} className="p-3 text-center text-xs">
                    {pct(x.perEngine[e] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div>
          {lb.notes && (
            <section className="card p-6">
              <h2 className="font-semibold">What stands out</h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{lb.notes}</p>
            </section>
          )}
          <section className={`card p-6 ${lb.notes ? "mt-6" : ""}`}>
            <h2 className="font-semibold">The pages AI cites for {lb.category}</h2>
            <p className="mt-1 text-sm text-muted">Third-party pages the engines linked to most often. Being on these pages is the strongest lever for getting recommended.</p>
            <ol className="mt-4 space-y-2 text-sm">
              {sources.map((s) => (
                <li key={s.url} className="flex gap-2">
                  <span className="w-8 shrink-0 text-right font-mono text-muted">{s.count}×</span>
                  <span className="min-w-0">
                    <a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-2">
                      {s.title || s.domain}
                    </a>
                    <span className="block text-xs text-muted">
                      {s.domain} · {SOURCE_LABELS[s.type as SourceType] ?? s.type}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <section className="card mt-6 p-6">
            <h2 className="font-semibold">Every question we asked</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
              {prompts.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="space-y-6">
          <div className="card p-6">
            <p className="font-semibold">Is your company on this list?</p>
            <p className="mt-2 text-sm text-muted">See who AI recommends instead of you, and which pages it reads. Free, about 60 seconds.</p>
            <Link href="/#check" className="btn-accent mt-4 w-full">
              Check my AI visibility
            </Link>
          </div>
          <div className="card p-6 text-sm">
            <h2 className="font-semibold">Method</h2>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-muted">
              <li>{prompts.length} neutral buyer questions that name no brand.</li>
              <li>Asked live with web search on: {engines.map(engineLabel).join(", ")}; most several times, because answers vary run to run.</li>
              <li>Share = the share of valid answers that mention the brand.</li>
              <li>Collected {(r.completedAt ?? r.createdAt).toUTCString().slice(0, 16)} (US, English).</li>
            </ul>
            <p className="mt-3 text-xs text-muted">
              Rankings can&apos;t be bought. WhyThem sells AI visibility reports, including to brands on this list. Not affiliated with any AI provider.{" "}
              <Link href="/methodology" className="underline">
                Full methodology
              </Link>
            </p>
          </div>
        </aside>
      </div>
    </article>
  );
}
