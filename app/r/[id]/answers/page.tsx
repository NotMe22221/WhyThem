import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getReport, reportAccess } from "@/lib/reports";
import { PageLoading } from "@/components/PageLoading";
import { engineLabel } from "@/components/report/parts";
import { privateTitle } from "@/components/report/meta";
import { IconArrowLeft, IconChevron } from "@/components/app/icons";
import type { StoredMetrics, ViewReport } from "@/lib/view";
import { answerIndex } from "@/lib/report-stats";
import { brandSpans, counted, sortEngines, trackedBrands, type AnswerRow } from "@/lib/report-numbers";
import type { TrackedBrand } from "@/lib/analysis/matcher";

export async function generateMetadata(props: PageProps<"/r/[id]/answers">): Promise<Metadata> {
  return privateTitle(props, "raw AI answers");
}

type Cite = { url: string; title?: string; domain?: string };
type Show = "you" | "rivals" | undefined;

/** Questions per page: keeps the page around 150 KB instead of 1.6 MB+ for a 50-question Pro report. */
const PER_PAGE = 10;
const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);

async function AnswersInner(props: PageProps<"/r/[id]/answers">) {
  await io();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = one(sp.t) ?? null;
  const s = one(sp.s) ?? null;
  const r = await getReport(id);
  const access = r ? reportAccess(r, t, s) : null;
  if (!r || !access || r.status !== "complete" || !r.metrics) notFound();
  const m = r.metrics as StoredMetrics;
  const brands = trackedBrands(m);
  const brandName = (k: string) => brands.find((b) => b.key === k)?.name ?? k;
  const brand = m.site?.brandName ?? r.domain;
  // White-label: the agency's client clicks a number on the report and lands here, so no WhyThem chrome, the agency's
  // name and logo on top and the agency's call to action at the end, as on the report itself.
  const wl = (r.whiteLabel as ViewReport["whiteLabel"]) ?? null;
  const agency = wl?.agencyName || "your agency";
  const wlCta = wl?.bookingUrl ? { href: wl.bookingUrl, label: "Book a call" } : wl?.contactEmail ? { href: `mailto:${wl.contactEmail}`, label: `Email ${agency}` } : null;

  const idx = await answerIndex(r.id, r.completedAt ? r.completedAt.getTime() : 0, brands);
  const allPrompts = idx.prompts;

  // Filters: one question (?q=), one engine (?engine=), answers naming one brand (?brand=), and the chips (?show=).
  const q = allPrompts.some((p) => p.id === one(sp.q)) ? one(sp.q) : undefined;
  const engine = idx.rows.some((x) => x.engine === one(sp.engine)) ? one(sp.engine) : undefined;
  const brandKey = brands.some((b) => b.key === one(sp.brand)) ? one(sp.brand) : undefined;
  const show: Show = sp.show === "you" || sp.show === "rivals" ? sp.show : undefined;
  // Any filter beyond the question shows only counted answers (what the report's numbers are built from).
  const countedOnly = !!(engine || brandKey || show);

  const base = idx.rows.filter((x) => (!q || x.promptId === q) && (!engine || x.engine === engine) && (!brandKey || x.brands.includes(brandKey)));
  const byShow = (x: AnswerRow, sh: Show) => !sh || (sh === "you" ? x.brands.includes("target") : x.brands.some((k) => k !== "target") && !x.brands.includes("target"));
  const matching = base.filter((x) => (countedOnly ? counted(x) : true) && byShow(x, show));
  const uncounted = countedOnly && !show && !brandKey ? base.filter((x) => !counted(x)).length : 0;
  const chipCount = (sh: Show) => base.filter((x) => counted(x) && byShow(x, sh)).length;

  const promptIds = new Set(matching.map((x) => x.promptId));
  const listed = allPrompts.filter((p) => (q ? p.id === q : promptIds.has(p.id)));
  const pages = Math.max(1, Math.ceil(listed.length / PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(one(sp.page) ?? "1", 10) || 1));
  const first = (page - 1) * PER_PAGE;
  const prompts = listed.slice(first, first + PER_PAGE);
  const onPage = new Set(prompts.map((p) => p.id));
  const rowsOnPage = matching.filter((x) => onPage.has(x.promptId));

  const db = await getDb();
  const texts = rowsOnPage.length
    ? await db
        .select({
          id: schema.engineRuns.id,
          answerText: sql<string | null>`left(${schema.engineRuns.answerText}, 6000)`,
          citations: schema.engineRuns.citations,
          collectedVia: schema.engineRuns.collectedVia,
          createdAt: schema.engineRuns.createdAt,
        })
        .from(schema.engineRuns)
        .where(
          inArray(
            schema.engineRuns.id,
            rowsOnPage.map((x) => x.id),
          ),
        )
    : [];
  const textById = new Map(texts.map((x) => [x.id, x]));

  const valid = idx.rows.filter(counted);
  const mentionedTotal = valid.filter((x) => x.brands.includes("target")).length;
  const tokenQ = access === "owner" ? `t=${encodeURIComponent(t!)}` : `s=${encodeURIComponent(s!)}`;
  const back = `/${r.kind === "teaser" ? "t" : "r"}/${id}?${tokenQ}`;
  const href = (f: { q?: string; engine?: string; brand?: string; show?: Show; page?: number }) => {
    const p = new URLSearchParams(tokenQ);
    if (f.q) p.set("q", f.q);
    if (f.engine) p.set("engine", f.engine);
    if (f.brand) p.set("brand", f.brand);
    if (f.show) p.set("show", f.show);
    if (f.page && f.page > 1) p.set("page", String(f.page));
    return `/r/${id}/answers?${p.toString()}`;
  };
  const cur = { q, engine, brand: brandKey, show };
  const engines = sortEngines([...new Set(idx.rows.map((x) => x.engine))]);
  const filtered = !!(q || engine || brandKey || show);
  // Small result sets (one question's answers on one engine) open by default.
  const openAll = rowsOnPage.length <= 6;

  const pager =
    pages > 1 ? (
      <nav aria-label="Pages of questions" className="flex flex-wrap items-center gap-2 text-sm">
        <span className="mr-2 text-muted">
          Questions {first + 1}–{first + prompts.length} of {listed.length}
        </span>
        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
          <a
            key={n}
            href={href({ ...cur, page: n })}
            aria-current={n === page ? "page" : undefined}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border px-2 ${n === page ? "border-foreground font-semibold" : "border-line text-muted hover:text-foreground"}`}
          >
            {n}
          </a>
        ))}
        {page < pages && (
          <a href={href({ ...cur, page: page + 1 })} className="ml-1 inline-flex min-h-11 items-center underline underline-offset-2">
            Next questions
          </a>
        )}
      </nav>
    ) : null;

  const chip = (on: boolean) =>
    `inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm ${on ? "border-foreground bg-foreground text-white" : "border-line bg-white text-foreground hover:border-line-strong"}`;

  return (
    <div className="mx-auto max-w-4xl px-5 py-12">
      {wl && <style>{".site-chrome{display:none}"}</style>}
      {wl && (wl.agencyName || wl.logoUrl) && (
        <div className="mb-6 flex items-center gap-3 border-b border-line pb-4">
          {wl.agencyName && <p className="min-w-0 text-sm text-muted">Prepared by {wl.agencyName}</p>}
          {wl.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={wl.logoUrl} alt={wl.agencyName ?? ""} className="ml-auto h-8 max-w-[140px] object-contain" />
          )}
        </div>
      )}
      <a href={back} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <IconArrowLeft className="h-4 w-4" /> Back to the report
      </a>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">Every AI answer behind this report</h1>
      <p className="mt-2 text-sm text-muted">
        {valid.length} answers to {allPrompts.length} buyer questions. {brand} is mentioned in {mentionedTotal}. These are the exact answers the engines gave, with the sources they
        cited, so you can check every number yourself.
      </p>

      <div className="mt-6 space-y-3">
        {(q || engine || brandKey) && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="text-muted">Showing</span>
            {q && <span className="badge font-normal">question {allPrompts.findIndex((p) => p.id === q) + 1}</span>}
            {engine && <span className="badge font-normal">{engineLabel(engine)}</span>}
            {brandKey && <span className="badge font-normal">answers naming {brandKey === "target" ? `${brand} (you)` : brandName(brandKey)}</span>}
            <a href={href({})} className="inline-flex min-h-11 items-center underline underline-offset-2">
              Show all answers
            </a>
          </p>
        )}
        <nav aria-label="Filter answers" className="flex flex-wrap gap-2">
          {(
            [
              [undefined, "All"],
              ["you", `Mentions ${brand}`],
              ["rivals", `Competitor named, not ${brand}`],
            ] as [Show, string][]
          ).map(([sh, label]) => (
            <a key={label} href={href({ ...cur, show: sh, page: 1 })} aria-current={show === sh ? "true" : undefined} className={chip(show === sh)}>
              {label}
              <span className={`tabular-nums text-xs ${show === sh ? "text-white/80" : "text-muted"}`}>{chipCount(sh)}</span>
            </a>
          ))}
        </nav>
        {!q && (
          <nav aria-label="Filter by engine" className="flex flex-wrap gap-x-3 gap-y-0 text-sm">
            <a
              href={href({ ...cur, engine: undefined, page: 1 })}
              aria-current={!engine ? "true" : undefined}
              className={`inline-flex min-h-11 items-center ${!engine ? "font-semibold" : "text-muted underline underline-offset-2 hover:text-foreground"}`}
            >
              All engines
            </a>
            {engines.map((e) => (
              <a
                key={e}
                href={href({ ...cur, engine: e, page: 1 })}
                aria-current={engine === e ? "true" : undefined}
                className={`inline-flex min-h-11 items-center ${engine === e ? "font-semibold" : "text-muted underline underline-offset-2 hover:text-foreground"}`}
              >
                {engineLabel(e)}
              </a>
            ))}
          </nav>
        )}
        {uncounted > 0 && (
          <p className="text-xs text-muted">
            {uncounted} more {uncounted === 1 ? "call" : "calls"} for {engine ? engineLabel(engine) : "this filter"} failed or showed no AI answer, so{" "}
            {uncounted === 1 ? "it isn't" : "they aren't"} counted and {uncounted === 1 ? "isn't" : "aren't"} shown.
          </p>
        )}
      </div>

      {pager && <div className="mt-6">{pager}</div>}
      <div className="mt-6 space-y-6">
        {prompts.length === 0 && <p className="card p-5 text-sm text-muted">No answers match {filtered ? "these filters" : "yet"}.</p>}
        {prompts.map((p) => {
          const n = allPrompts.findIndex((x) => x.id === p.id) + 1;
          const order = sortEngines(engines);
          const rs = rowsOnPage.filter((x) => x.promptId === p.id).sort((a, b) => order.indexOf(a.engine) - order.indexOf(b.engine) || a.run - b.run);
          return (
            <section key={p.id} id={`q-${p.id}`} className="card scroll-mt-24 p-5">
              <h2 className="font-semibold">
                <span className="mr-2 font-mono text-sm text-muted">{n}.</span>
                {p.text}
                {p.intent === "branded" && <span className="badge ml-2 align-middle font-normal">names you</span>}
              </h2>
              {!q && (
                <a href={href({ q: p.id })} className="mt-1 inline-flex min-h-11 items-center text-xs text-muted underline underline-offset-2">
                  Link to this question
                </a>
              )}
              <div className="mt-3 space-y-2">
                {rs.map((x) => {
                  const d = textById.get(x.id);
                  const mentions = x.brands.includes("target");
                  const others = x.brands.filter((k) => k !== "target");
                  const cites = ((d?.citations as Cite[] | null) ?? []).slice(0, 12);
                  const status = !x.ok ? "Engine error" : x.noResult ? "No AI answer shown" : mentions ? `Mentions ${brand}` : `Doesn't mention ${brand}`;
                  const tone = !x.ok || x.noResult ? "bg-stone-100 text-muted" : mentions ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800";
                  return (
                    <details key={x.id} open={openAll || undefined} className="group rounded-lg border border-line bg-white">
                      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
                        <IconChevron className="h-4 w-4 -rotate-90 text-muted transition-transform group-open:rotate-0 motion-reduce:transition-none" />
                        <span className="font-medium">{engineLabel(x.engine)}</span>
                        <span className="text-xs text-muted">run {x.run}</span>
                        <span className={`badge ml-auto ${tone}`}>{status}</span>
                        {counted(x) && (
                          <span className="basis-full pl-6 text-xs text-muted">
                            {others.length ? `Names ${others.map(brandName).join(", ")}` : "Names no tracked competitor"} · you: {mentions ? "mentioned" : "not mentioned"}
                          </span>
                        )}
                      </summary>
                      <div className="border-t border-line px-4 py-3">
                        {counted(x) ? (
                          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                            <Highlighted text={d?.answerText ?? ""} brands={brands} />
                          </p>
                        ) : (
                          <p className="text-sm text-muted">
                            {x.noResult ? "The engine didn't show an AI answer for this question." : "This call failed and isn't counted in the report."}
                          </p>
                        )}
                        {cites.length > 0 && (
                          <div className="mt-3">
                            <p className="text-xs font-medium text-muted">Sources cited</p>
                            <ul className="mt-1 text-xs">
                              {cites.map((c) => {
                                const host = c.domain || c.url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
                                return (
                                  <li key={c.url} className="min-w-0">
                                    {/* 44px tap target; long titles are cut, the domain always shows. */}
                                    <a href={c.url} target="_blank" rel="noreferrer noopener" className="flex min-h-11 min-w-0 items-center gap-2 hover:text-foreground">
                                      <span className="min-w-0 truncate underline underline-offset-2">{c.title || host}</span>
                                      {c.title && host && <span className="shrink-0 text-muted">{host}</span>}
                                    </a>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                        {d && (
                          <p className="mt-3 text-xs text-muted">
                            Collected {new Date(d.createdAt).toUTCString().slice(0, 22)} UTC · via {d.collectedVia === "demo" ? "demo data" : d.collectedVia}
                          </p>
                        )}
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
      {wl && wlCta && (
        <div className="card mt-12 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
          <p className="font-medium">Questions about these answers? Talk to {agency}.</p>
          <a href={wlCta.href} className="btn-primary">
            {wlCta.label}
          </a>
        </div>
      )}
      {wl?.showPoweredBy && <p className="mt-10 text-center text-xs text-muted">Powered by WhyThem</p>}
    </div>
  );
}

/** Answer text with every tracked brand name in bold (you: highlighted). */
function Highlighted({ text, brands }: { text: string; brands: TrackedBrand[] }) {
  const spans = brandSpans(text, brands);
  const out: React.ReactNode[] = [];
  let at = 0;
  spans.forEach((sp, i) => {
    if (sp.start > at) out.push(text.slice(at, sp.start));
    out.push(
      <strong key={i} className={sp.key === "target" ? "rounded bg-amber-100 px-0.5 font-semibold" : "font-semibold"}>
        {text.slice(sp.start, sp.end)}
      </strong>,
    );
    at = sp.end;
  });
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

export default function AnswersPage(props: PageProps<"/r/[id]/answers">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AnswersInner {...props} />
    </Suspense>
  );
}
