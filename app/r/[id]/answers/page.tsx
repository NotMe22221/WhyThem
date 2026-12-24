import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, tokenOk } from "@/lib/reports";
import { PageLoading } from "@/components/PageLoading";
import { engineLabel } from "@/components/report/parts";
import { privateTitle } from "@/components/report/meta";
import { IconArrowLeft, IconChevron } from "@/components/app/icons";

export async function generateMetadata(props: PageProps<"/r/[id]/answers">): Promise<Metadata> {
  return privateTitle(props, "raw AI answers");
}

type Cite = { url: string; title?: string; domain?: string };

/** Questions per page: keeps the page around 150 KB instead of 1.6 MB+ for a 50-question Pro report. */
const PER_PAGE = 10;
/** True when the stored extraction lists the target brand (computed in SQL so the JSON never leaves the DB). */
const mentionsTarget = sql<boolean>`coalesce((${schema.engineRuns.extraction} -> 'brandsInOrder') @> '["target"]'::jsonb, false)`;

async function AnswersInner(props: PageProps<"/r/[id]/answers">) {
  await io();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, t) || r.status !== "complete") notFound();
  const db = await getDb();
  const allPrompts = await db
    .select({ id: schema.prompts.id, text: schema.prompts.text })
    .from(schema.prompts)
    .where(eq(schema.prompts.reportId, id))
    .orderBy(asc(schema.prompts.position));
  const pages = Math.max(1, Math.ceil(allPrompts.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1));
  const first = (page - 1) * PER_PAGE;
  const prompts = allPrompts.slice(first, first + PER_PAGE);
  const [totals] = await db
    .select({
      valid: sql<number>`count(*) filter (where ${schema.engineRuns.ok} and not ${schema.engineRuns.noResult})::int`,
      mentioned: sql<number>`count(*) filter (where ${schema.engineRuns.ok} and not ${schema.engineRuns.noResult} and ${mentionsTarget})::int`,
    })
    .from(schema.engineRuns)
    .where(eq(schema.engineRuns.reportId, id));
  const runs = prompts.length
    ? await db
        .select({
          promptId: schema.engineRuns.promptId,
          engine: schema.engineRuns.engine,
          run: schema.engineRuns.run,
          ok: schema.engineRuns.ok,
          noResult: schema.engineRuns.noResult,
          answerText: sql<string | null>`left(${schema.engineRuns.answerText}, 6000)`,
          citations: schema.engineRuns.citations,
          collectedVia: schema.engineRuns.collectedVia,
          createdAt: schema.engineRuns.createdAt,
          mentions: mentionsTarget,
        })
        .from(schema.engineRuns)
        .where(and(eq(schema.engineRuns.reportId, id), inArray(schema.engineRuns.promptId, prompts.map((p) => p.id))))
    : [];
  const brand = (r.metrics as { site?: { brandName?: string } } | null)?.site?.brandName ?? r.domain;
  const q = `t=${encodeURIComponent(t!)}`;
  const back = `/${r.kind === "teaser" ? "t" : "r"}/${id}?${q}`;
  const pageHref = (n: number) => `/r/${id}/answers?${q}${n > 1 ? `&page=${n}` : ""}`;
  const pager =
    pages > 1 ? (
      <nav aria-label="Pages of questions" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="mr-2 text-muted">
          Questions {first + 1}–{first + prompts.length} of {allPrompts.length}
        </span>
        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
          <a
            key={n}
            href={pageHref(n)}
            aria-current={n === page ? "page" : undefined}
            className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-md border px-2 ${n === page ? "border-foreground font-semibold" : "border-line text-muted hover:text-foreground"}`}
          >
            {n}
          </a>
        ))}
        {page < pages && (
          <a href={pageHref(page + 1)} className="ml-1 underline underline-offset-2">
            Next questions
          </a>
        )}
      </nav>
    ) : null;

  return (
    <div className="mx-auto max-w-4xl px-5 py-12">
      <a href={back} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <IconArrowLeft className="h-4 w-4" /> Back to the report
      </a>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Every AI answer behind this report</h1>
      <p className="mt-2 text-sm text-muted">
        {totals?.valid ?? 0} answers to {allPrompts.length} buyer questions. {brand} is mentioned in {totals?.mentioned ?? 0}. These are the exact answers the engines gave, with the sources they cited, so
        you can check every number yourself.
      </p>
      {pager && <div className="mt-6">{pager}</div>}
      <div className="mt-6 space-y-6">
        {prompts.map((p, i) => {
          const rs = runs.filter((x) => x.promptId === p.id).sort((a, b) => a.engine.localeCompare(b.engine) || a.run - b.run);
          return (
            <section key={p.id} className="card p-5">
              <h2 className="font-semibold">
                <span className="mr-2 font-mono text-sm text-muted">{first + i + 1}.</span>
                {p.text}
              </h2>
              <div className="mt-3 space-y-2">
                {rs.map((x) => {
                  const mentions = !!x.mentions;
                  const cites = ((x.citations as Cite[] | null) ?? []).slice(0, 12);
                  const status = !x.ok ? "Engine error" : x.noResult ? "No AI answer shown" : mentions ? `Mentions ${brand}` : `Doesn't mention ${brand}`;
                  const tone = !x.ok || x.noResult ? "bg-stone-100 text-muted" : mentions ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800";
                  return (
                    <details key={`${x.engine}-${x.run}`} className="group rounded-lg border border-line bg-white">
                      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                        <IconChevron className="h-4 w-4 -rotate-90 text-muted transition-transform group-open:rotate-0 motion-reduce:transition-none" />
                        <span className="font-medium">{engineLabel(x.engine)}</span>
                        <span className="text-xs text-muted">run {x.run}</span>
                        <span className={`badge ml-auto ${tone}`}>{status}</span>
                      </summary>
                      <div className="border-t border-line px-4 py-3">
                        {x.ok && !x.noResult ? (
                          <p className="whitespace-pre-wrap text-sm leading-relaxed">{x.answerText ?? ""}</p>
                        ) : (
                          <p className="text-sm text-muted">{x.noResult ? "The engine didn't show an AI answer for this question." : "This call failed and isn't counted in the report."}</p>
                        )}
                        {cites.length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs font-medium text-muted">Sources cited</p>
                            <ul className="mt-1 space-y-0.5 text-xs">
                              {cites.map((c) => (
                                <li key={c.url} className="truncate">
                                  <a href={c.url} target="_blank" rel="noreferrer noopener" className="underline">
                                    {c.title || c.domain || c.url}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <p className="mt-3 text-xs text-muted">
                          Collected {new Date(x.createdAt).toUTCString().slice(0, 22)} UTC · via {x.collectedVia === "demo" ? "demo data" : x.collectedVia}
                        </p>
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {pager && <div className="mt-8">{pager}</div>}
    </div>
  );
}

export default function AnswersPage(props: PageProps<"/r/[id]/answers">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AnswersInner {...props} />
    </Suspense>
  );
}
