import Link from "next/link";
import type { ViewReport } from "@/lib/view";
import { pct } from "@/lib/view";
import { EVIDENCE } from "@/lib/analysis/recommendations";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import { SCORE_WEIGHTS } from "@/lib/analysis/scoring";
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";
import { Bar, Cell, Light, ScoreDial, Section, TableRegion, engineLabel, engineShort } from "./parts";
import { ReportNav } from "@/components/app/ReportNav";
import { IconAlert, IconArrow, IconCheck, IconChevron, IconLock, IconShare, IconX } from "@/components/app/icons";
import { CopyButton } from "./CopyButton";
import { PrintButton } from "./PrintButton";
import { PrintExpand } from "./PrintExpand";
import { ShareBar } from "@/components/ShareBar";
import { Changes } from "./Changes";
import { intentLabel } from "@/components/app/checkout-parts";

const NAV: [string, string][] = [
  ["summary", "Scorecard"],
  ["about-you", "What AI says"],
  ["instead", "Who wins"],
  ["prompts", "Questions"],
  ["sources", "Sources"],
  ["technical", "Technical"],
  ["content", "Content gaps"],
  ["fixkit", "Fix kit"],
  ["plan", "Plan"],
  ["method", "Method"],
];

export function FullReport({
  r,
  upgradeHref,
  planHref,
  shareUrl,
  previous,
  rerun,
  answersHref,
  upgradeLabel,
  pdfHref,
  sample,
}: {
  /** Public sample: prospects see a buy card instead of customer-only instructions. */
  sample?: { proPrice: string; checkoutHref: string };
  r: ViewReport;
  upgradeHref?: string;
  planHref?: string;
  shareUrl?: string;
  answersHref?: string;
  upgradeLabel?: string;
  pdfHref?: string;
  previous?: ViewReport;
  rerun?: React.ReactNode;
}) {
  const m = r.metrics;
  const brand = m.site.brandName;
  const engines = m.usableEngines;
  const allEngines = Object.keys(m.engines);
  const rivals = m.brands.filter((b) => !b.isTarget);
  const me = m.brands.find((b) => b.isTarget);
  const maxSov = Math.max(...m.brands.map((b) => b.sov), 0.0001);
  const isPro = r.kind === "pro";
  const wl = r.whiteLabel;
  const brandColor = wl?.primaryColor ?? m.site.primaryColor ?? "#0f766e";
  const totalAnswers = m.overall.answersTotal;
  const siteRead = m.site.usedContextDev || m.site.pages.length > 0 || Number(m.site.urlInventory.total ?? 0) > 0;

  return (
    <div style={{ ["--brand" as string]: brandColor }}>
      {wl && <style>{".site-chrome{display:none}"}</style>}
      <PrintExpand />
      {r.demo && (
        <div className="no-print bg-amber-100 px-5 py-2 text-center text-sm text-amber-900">
          Demo data: engine answers in this report are synthetic because API keys aren&apos;t configured. Don&apos;t share it as real results.
        </div>
      )}

      {/* Cover */}
      <div className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 pb-8 pt-10 sm:flex-row sm:items-end sm:justify-between sm:pt-12">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              {m.site.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.site.logo} alt="" className="h-10 w-10 rounded-lg border border-line bg-white object-contain p-1" />
              )}
              <p className="text-sm text-muted">{wl?.agencyName ? `Prepared by ${wl.agencyName}` : "AI search visibility report"}</p>
              {wl?.logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={wl.logoUrl} alt={wl.agencyName ?? ""} className="ml-auto h-8 max-w-[140px] object-contain" />
              )}
            </div>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">{brand}</h1>
            <p className="mt-3 text-sm text-muted">
              {r.domain} · {m.site.category} · {new Date(r.completedAt ?? r.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}
            </p>
            <p className="mt-1 text-sm tabular-nums text-muted">
              {engines.length} AI engines · {m.overall.promptsTotal} buyer questions · {totalAnswers} AI answers analysed
            </p>
          </div>
          {(planHref || pdfHref) && (
            <div className="no-print flex flex-wrap gap-2">
              {planHref && (
                <Link href={planHref} className="btn-primary">
                  Open action plan
                </Link>
              )}
              <PrintButton href={pdfHref} />
            </div>
          )}
        </div>
        {shareUrl && (
          <div className="no-print mx-auto max-w-6xl px-5 pb-6">
            <details className="group sm:hidden">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                <IconShare className="h-4 w-4 text-muted" /> Share this report
                <IconChevron className="h-4 w-4 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <ShareBar
                className="mt-2"
                url={shareUrl}
                title={`${brand}: AI visibility report`}
                text={`Our AI visibility report for ${brand}${wl ? "" : " from WhyThem"}: who ChatGPT, Gemini and Perplexity recommend, and what to fix.`}
              />
            </details>
            <div className="hidden items-center gap-3 sm:flex">
              <span className="text-sm text-muted">Share</span>
              <ShareBar
                url={shareUrl}
                title={`${brand}: AI visibility report`}
                text={`Our AI visibility report for ${brand}${wl ? "" : " from WhyThem"}: who ChatGPT, Gemini and Perplexity recommend, and what to fix.`}
              />
            </div>
          </div>
        )}
      </div>
      <ReportNav items={previous ? [["changes", "What changed"], ...NAV] : NAV} chromeless={!!wl} />

      <div className="mx-auto max-w-6xl px-5">
        {rerun && <div className="pb-10 pt-8">{rerun}</div>}
        {previous && <Changes now={r} before={previous} />}
        {/* 1. Scorecard */}
        <Section n={1} id="summary" title="Executive scorecard">
          <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
            <div className="card flex flex-col items-center justify-center p-6">
              <ScoreDial score={r.score} grade={m.grade} />
              <p className="mt-3 text-center text-xs text-muted">AI Visibility Score</p>
            </div>
            <div className="card p-6">
              <h3 className="text-xl font-semibold leading-snug">{r.summary.headline}</h3>
              <p className="mt-3 text-sm leading-relaxed text-muted">{r.summary.summary}</p>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <Kpi label="Mentioned in" value={pct(m.overall.mentionRate)} sub="of AI answers" />
                <Kpi label="Share of voice" value={pct(m.overall.sov)} sub={`vs ${rivals[0]?.name ?? "leader"} ${pct(rivals[0]?.sov)}`} />
                <Kpi label="Questions won" value={`${m.overall.promptsWon}/${m.overall.promptsTotal}`} sub="most-mentioned brand" />
              </div>
            </div>
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {allEngines.map((e) => {
              const em = m.engines[e];
              return (
                <div key={e} className="card p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium">{engineLabel(e)}</p>
                    {em.available && em.answers > 0 ? <Light rate={em.mentionRate} /> : null}
                  </div>
                  {em.available && em.answers > 0 ? (
                    <>
                      <p className="mt-2 text-2xl font-semibold">{pct(em.mentionRate)}</p>
                      <p className="text-xs text-muted">
                        mentioned in {Math.round(em.mentionRate * em.answers)} of {em.answers} answers · range {pct(em.ci[0])}–{pct(em.ci[1])}
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-muted">
                      {em.noResultCount > 0 && em.answers === 0
                        ? "No AI Overview shown for these questions."
                        : sample
                          ? "Not collected in this run (the engine was unavailable)."
                          : "Temporarily unavailable — included in your re-run."}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="card p-6">
              <p className="eyebrow">Share of AI answers mentioning each brand</p>
              <ul className="mt-4 space-y-3">
                {[...rivals.slice(0, 3), ...(me ? [me] : [])]
                  .sort((a, b) => b.mentionRate - a.mentionRate)
                  .map((b) => (
                    <li key={b.key} className="flex items-center gap-3 text-sm">
                      <span className={`w-32 leading-tight ${b.isTarget ? "font-semibold" : "truncate font-medium"}`}>{b.isTarget ? `${brand} (you)` : b.name}</span>
                      <Bar value={b.mentionRate} highlight={b.isTarget} />
                      <span className="w-14 text-right text-muted">{pct(b.mentionRate)}</span>
                    </li>
                  ))}
              </ul>
            </div>
            <div className="card p-6">
              <p className="eyebrow">Your highest-impact fixes</p>
              <ol className="mt-4 space-y-3 text-sm">
                {r.fixes.slice(0, 3).map((f, i) => (
                  <li key={f.id} className="flex gap-3">
                    <span className="font-mono text-muted">{i + 1}.</span>
                    <span>
                      <span className="font-medium">{f.title}</span>
                      <span className="ml-2 text-xs text-muted">
                        {f.impact} impact · {f.effort} effort
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </Section>

        {/* 2. What AI says */}
        <Section n={2} id="about-you" title="What AI says about you" intro="Verbatim quotes from the answers. Where an engine never mentioned you, we show what it said instead.">
          <div className="grid gap-4 md:grid-cols-2">
            {m.quotes.aboutYou.map((q, i) => (
              <figure key={i} className="card p-5">
                <figcaption className="text-xs text-muted">
                  {engineLabel(q.engine)} · asked &ldquo;{q.prompt}&rdquo;
                </figcaption>
                <blockquote className="mt-3 text-sm leading-relaxed">&ldquo;{q.quote}&rdquo;</blockquote>
                <p className={`mt-3 text-xs ${q.sentiment >= 0.35 ? "text-emerald-700" : q.sentiment < -0.15 ? "text-red-700" : "text-muted"}`}>
                  Tone: {q.sentiment >= 0.35 ? "positive" : q.sentiment < -0.15 ? "negative" : "neutral"}
                </p>
              </figure>
            ))}
            {m.quotes.insteadOfYou.map((q, i) => (
              <figure key={`i${i}`} className="card border-dashed p-5">
                <figcaption className="text-xs text-muted">
                  {engineLabel(q.engine)} never mentioned {brand}. Asked &ldquo;{q.prompt}&rdquo;, it said:
                </figcaption>
                <blockquote className="mt-3 text-sm leading-relaxed">&ldquo;{q.quote}&rdquo;</blockquote>
              </figure>
            ))}
          </div>
          {isPro ? (
            <div className="mt-8">
              <h3 className="font-semibold">Facts AI gets wrong</h3>
              {m.factErrors.length ? (
                <>
                  <ul className="mt-3 space-y-3 md:hidden">
                    {m.factErrors.map((f, i) => (
                      <li key={i} className="card p-4 text-sm">
                        <p className="text-xs font-medium text-muted">What AI said · {engineShort(f.engine)}</p>
                        <p className="mt-1">{f.claim}</p>
                        <p className="mt-3 text-xs font-medium text-muted">What your site says</p>
                        <p className="mt-1">
                          {f.truth}
                          {f.sourceUrl && (
                            <a href={f.sourceUrl} className="ml-1 text-xs text-muted underline" target="_blank" rel="noreferrer">
                              source
                            </a>
                          )}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <div className="card mt-3 hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-line text-xs text-muted">
                        <tr>
                          <th className="p-3 font-medium">What AI said</th>
                          <th className="p-3 font-medium">What your site says</th>
                          <th className="p-3 font-medium">Engine</th>
                        </tr>
                      </thead>
                      <tbody>
                        {m.factErrors.map((f, i) => (
                          <tr key={i} className="border-b border-line/60 align-top last:border-0">
                            <td className="p-3">{f.claim}</td>
                            <td className="p-3">
                              {f.truth}
                              {f.sourceUrl && (
                                <a href={f.sourceUrl} className="ml-1 text-xs text-muted underline" target="_blank" rel="noreferrer">
                                  source
                                </a>
                              )}
                            </td>
                            <td className="p-3 text-muted">{engineShort(f.engine)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <p className="mt-2 text-sm text-muted">We didn&apos;t find clear factual errors in what AI said about you.</p>
              )}
            </div>
          ) : (
            <Locked href={upgradeHref} text="Fact-check of what AI says about you is included in the Pro Report." />
          )}
        </Section>

        {/* 3. Who wins */}
        <Section
          n={3}
          id="instead"
          title="Who gets recommended instead"
          intro="Share of voice = a brand's mentions as a share of all tracked-brand mentions. Per-engine columns show how often each brand appears in that engine's answers."
        >
          <TableRegion label="Who gets recommended: brands by share of voice">
            <table className="w-full min-w-[720px] text-left text-sm tabular-nums">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] bg-white p-3 font-medium">Brand</th>
                  <th className="w-48 p-3 font-medium">Share of voice</th>
                  <th className="p-3 font-medium">Recommended</th>
                  <th className="p-3 font-medium">Questions won</th>
                  {engines.map((e) => (
                    <th key={e} className="whitespace-nowrap p-3 text-center font-medium">
                      {engineShort(e)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.brands.slice(0, 14).map((b) => {
                  const comp = r.competitors.find((c) => c.key === b.key);
                  return (
                    <tr key={b.key} className={`border-b border-line/60 last:border-0 ${b.isTarget ? "bg-surface-muted font-semibold" : ""}`}>
                      <td className={`sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] max-w-[9.5rem] p-3 sm:max-w-none ${b.isTarget ? "bg-surface-muted" : "bg-white"}`}>
                        <span className="block truncate sm:inline">{b.name}</span>
                        {b.isTarget && <span className="ml-1 text-xs font-normal text-muted">(you)</span>}
                        {comp?.discovered && <span className="badge-warn ml-1 font-normal">discovered</span>}
                      </td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <Bar value={b.sov} max={maxSov} highlight={b.isTarget} />
                          <span className="w-10 text-right text-xs">{pct(b.sov)}</span>
                        </div>
                      </td>
                      <td className="p-3">{pct(b.recRate)}</td>
                      <td className="p-3">{b.promptsWon}</td>
                      {engines.map((e) => (
                        <td key={e} className="p-3 text-center text-xs">
                          {pct(b.perEngine[e])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableRegion>
          {r.competitors.some((c) => c.discovered) && (
            <p className="mt-3 text-sm text-muted">
              <span className="badge-warn">discovered</span> brands weren&apos;t on your competitor list, but AI recommended them in at least 10% of answers.
            </p>
          )}
        </Section>

        {/* 4. Prompts */}
        <Section
          n={4}
          id="prompts"
          title="Question-by-question evidence"
          intro="Each cell shows how many of that engine's answers mentioned you (mentioned / answers). The winner is the brand mentioned most across all engines."
        >
          {answersHref && (
            <p className="no-print -mt-2 mb-4 text-sm">
              <a href={answersHref} className="font-medium underline underline-offset-4">
                Read every raw AI answer and its sources <IconArrow className="ml-1 inline h-3.5 w-3.5 align-[-2px]" />
              </a>
            </p>
          )}
          <TableRegion label="Question-by-question evidence">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-line text-xs text-muted">
                <tr>
                  <th className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] bg-white p-3 font-medium">Buyer question</th>
                  <th className="p-3 font-medium">Winner</th>
                  {engines.map((e) => (
                    <th key={e} className="whitespace-nowrap p-3 text-center font-medium">
                      {engineShort(e)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {m.prompts.map((p) => (
                  <tr key={p.id} className="border-b border-line/60 last:border-0">
                    <td className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] w-[11.5rem] min-w-[11.5rem] bg-white p-3 sm:w-auto sm:min-w-[16rem] sm:max-w-md">
                      <span className="block leading-snug">{p.text}</span>
                      <span className="badge mt-1.5 font-normal">{intentLabel(p.intent)}</span>
                    </td>
                    <td className={`p-3 text-sm ${p.winnerIsTarget ? "font-semibold text-accent" : ""}`}>{p.winner ?? "—"}</td>
                    {engines.map((e) => {
                      const c = p.perEngine[e];
                      return (
                        <td key={e} className="p-3 text-center">
                          {c ? (
                            c.total === 0 && c.noResult ? (
                              <span className="text-xs text-muted">no AIO</span>
                            ) : (
                              <Cell k={c.mentioned} n={c.total} />
                            )
                          ) : (
                            <span className="text-xs text-muted">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableRegion>
        </Section>

        {/* 5. Sources */}
        <Section
          n={5}
          id="sources"
          title="Where AI gets its information"
          intro={`The engines cited ${m.sources.totalCitations} sources. The outreach list shows frequently cited pages that mention your competitors but not you. These are the pages to get onto.`}
        >
          <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
            <div className="card p-6">
              <p className="eyebrow">Citations by source type</p>
              <ul className="mt-4 space-y-3 text-sm">
                {Object.entries(m.sources.share)
                  .sort((a, b) => b[1] - a[1])
                  .map(([t, v]) => (
                    <li key={t}>
                      <div className="flex justify-between">
                        <span>{SOURCE_LABELS[t as SourceType] ?? t}</span>
                        <span className="text-muted">{pct(v)}</span>
                      </div>
                      <Bar value={v} max={Math.max(...Object.values(m.sources.share))} highlight={t === "own"} />
                    </li>
                  ))}
              </ul>
            </div>
            <TableRegion label="Pages AI cites: outreach list" hint={false} className="min-w-0">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-line text-xs text-muted">
                  <tr>
                    <th className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] bg-white p-3 font-medium">Page AI cites</th>
                    <th className="p-3 font-medium">Mentions</th>
                    <th className="p-3 font-medium">Cited by</th>
                    <th className="p-3 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(isPro ? m.outreach : m.outreach.slice(0, 8)).map((o) => (
                    <tr key={o.url} className="border-b border-line/60 last:border-0 align-top">
                      <td className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] w-[11rem] min-w-[11rem] bg-white p-3 sm:w-auto sm:max-w-xs">
                        <a href={o.url} target="_blank" rel="noreferrer" className="font-medium underline decoration-line underline-offset-2 hover:decoration-foreground">
                          {o.title || o.domain}
                        </a>
                        <p className="text-xs text-muted">
                          {o.domain} · {SOURCE_LABELS[o.type as SourceType] ?? o.type}
                        </p>
                      </td>
                      <td className="p-3 text-xs">
                        {o.competitorsMentioned
                          .slice(0, 3)
                          .map((k) => m.brands.find((b) => b.key === k)?.name ?? k)
                          .join(", ") || "—"}
                      </td>
                      <td className="p-3 text-xs text-muted">
                        {o.engines.map(engineShort).join(", ")} ({o.citations}×)
                      </td>
                      <td className="p-3 text-xs font-medium">{o.action}</td>
                    </tr>
                  ))}
                  {m.outreach.length === 0 && (
                    <tr>
                      <td className="p-4 text-sm text-muted" colSpan={4}>
                        No frequently cited third-party pages left you out. Nice.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {!isPro && m.outreach.length > 8 && <Locked href={upgradeHref} text={`${m.outreach.length - 8} more pages in the Pro Report.`} inline />}
            </TableRegion>
          </div>
        </Section>

        {/* 6. Technical */}
        <Section
          n={6}
          id="technical"
          title="Technical checks"
          intro="Pass/fail gates that can stop AI engines from reading or quoting your site. Hygiene items are optional and have no proven effect on AI citations."
        >
          <div className="grid gap-3 md:grid-cols-2">
            {r.tech.map((t) => (
              <div key={t.id} className="card flex gap-3 p-4">
                <span
                  role="img"
                  aria-label={t.status === "pass" ? "Pass" : t.status === "fail" ? (t.hygiene ? "Optional, not done" : "Fail") : "Not checked"}
                  className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs text-white ${
                    t.status === "pass" ? "bg-emerald-600" : t.status === "fail" ? (t.hygiene ? "bg-stone-400" : "bg-red-600") : "bg-stone-300"
                  }`}
                >
                  {t.status === "pass" ? <IconCheck className="h-3.5 w-3.5" /> : t.status === "fail" ? <IconX className="h-3.5 w-3.5" /> : <IconAlert className="h-3.5 w-3.5" />}
                </span>
                <div>
                  <p className="text-sm font-medium">
                    {t.label}
                    {t.hygiene && <span className="badge ml-2 font-normal">Optional</span>}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{t.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </Section>

        {/* 7. Content gaps */}
        <Section n={7} id="content" title="Content gaps" intro="Page types AI engines lean on when they recommend vendors, and whether your site has them.">
          {!siteRead && (
            <p className="mb-4 text-sm text-muted">We couldn&apos;t read enough of {r.domain} to check these reliably, so they&apos;re marked &ldquo;Not checked&rdquo;.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Comparison pages (“vs”)", m.site.urlInventory.hasCompare],
              ["Alternatives pages", m.site.urlInventory.hasAlternatives],
              ["Clear pricing page", m.site.urlInventory.hasPricing],
              ["FAQ", m.site.urlInventory.hasFaq],
              ["Case studies / customers", m.site.urlInventory.hasCaseStudies],
              ["About / company page", m.site.urlInventory.hasAbout],
            ].map(([label, ok]) => (
              <div key={String(label)} className="card flex items-center justify-between p-4 text-sm">
                <span>{label}</span>
                {siteRead ? <span className={ok ? "text-emerald-700" : "text-red-700"}>{ok ? "Found" : "Missing"}</span> : <span className="text-muted">Not checked</span>}
              </div>
            ))}
          </div>
          {m.site.pages.length > 0 && (
            <TableRegion label="Key pages checked" className="mt-6">
              <table className="w-full min-w-[560px] text-left text-sm tabular-nums">
                <thead className="border-b border-line text-xs text-muted">
                  <tr>
                    <th className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] bg-white p-3 font-medium">Key page</th>
                    <th className="p-3 font-medium">Words</th>
                    <th className="p-3 font-medium">Statistics found</th>
                    <th className="p-3 font-medium">Structured data</th>
                  </tr>
                </thead>
                <tbody>
                  {m.site.pages.map((p) => (
                    <tr key={p.url} className="border-b border-line/60 last:border-0">
                      <td className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] max-w-[11rem] truncate bg-white p-3 sm:max-w-xs">
                        {p.url.replace(/^https?:\/\//, "")}
                      </td>
                      <td className="p-3">{p.words}</td>
                      <td className={`p-3 ${p.stats < 2 ? "text-red-700" : ""}`}>{p.stats}</td>
                      <td className="p-3 text-xs text-muted">{p.jsonLdTypes.slice(0, 3).join(", ") || "none"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableRegion>
          )}
          <p className="mt-4 text-xs text-muted">
            Why statistics matter: {EVIDENCE["geo-paper"].claim} ({EVIDENCE["geo-paper"].source})
          </p>
        </Section>

        {/* 8. Fix kit */}
        <Section n={8} id="fixkit" title="Fix kit" intro="Ready-to-paste assets drafted from your own site's facts. Review before publishing.">
          {isPro && r.fixkit ? (
            <FixKitView kit={r.fixkit} />
          ) : isPro ? (
            <p className="text-sm text-muted">The fix kit couldn&apos;t be generated for this run. It will be included in your free re-run.</p>
          ) : (
            <Locked href={upgradeHref} text="Drafted FAQ, comparison page, facts page and pitch emails are included in the Pro Report." />
          )}
        </Section>

        {/* 9. Plan */}
        <Section
          n={9}
          id="plan"
          title="Your 30/60/90-day plan"
          intro="Quick wins first, then the higher-impact off-site work that takes longer. Within each phase, fixes are ranked by strength of evidence."
        >
          {planHref && (
            <div className="no-print card mb-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm">
                <span className="font-medium">Turn this into a checklist.</span>{" "}
                <span className="text-muted">Tick tasks off with your team, add them to your calendar, or import them into Notion, Trello or Asana.</span>
              </p>
              <Link href={planHref} className="btn-primary shrink-0">
                Open action plan
              </Link>
            </div>
          )}
          <div className="space-y-8">
            {[30, 60, 90].map((phase) => {
              const list = r.fixes.filter((f) => f.phase === phase);
              if (!list.length) return null;
              return (
                <div key={phase}>
                  <h3 className="font-semibold">First {phase} days</h3>
                  <div className="mt-3 space-y-3">
                    {list.map((f) => (
                      <details key={f.id} className="card group p-5" open={phase === 30}>
                        <summary className="flex min-h-11 cursor-pointer list-none items-start gap-3 [&::-webkit-details-marker]:hidden">
                          <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
                            <span className="font-medium">{f.title}</span>
                            <span className="badge">{f.impact} impact</span>
                            <span className="badge">{f.effort} effort</span>
                          </span>
                          <IconChevron className="mt-1 h-4 w-4 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                        </summary>
                        <p className="mt-3 text-sm leading-relaxed text-muted">{f.why}</p>
                        <div className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{f.how}</div>
                        {f.evidence.length > 0 && (
                          <p className="mt-3 text-xs text-muted">
                            Evidence:{" "}
                            {f.evidence.map((id, i) => (
                              <span key={id}>
                                {i > 0 && "; "}
                                <a className="underline" href={EVIDENCE[id]?.url} target="_blank" rel="noreferrer">
                                  {EVIDENCE[id]?.source}
                                </a>
                              </span>
                            ))}
                          </p>
                        )}
                      </details>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>

        {/* 10. Method */}
        <Section n={10} id="method" title="Methodology and caveats">
          <div className="grid gap-6 text-sm leading-relaxed lg:grid-cols-2">
            <div className="card p-6">
              <h3 className="font-semibold">How this report was produced</h3>
              <ul className="mt-3 space-y-2 text-muted">
                {allEngines.map((e) => (
                  <li key={e}>
                    <span className="text-foreground">{engineLabel(e)}</span>:{" "}
                    {m.engineVia[e] === "demo" ? "demo data (no API key configured)" : (ENGINE_LABELS[(m.engineVia[e] ?? e) as EngineId]?.via ?? m.engineVia[e])}
                  </li>
                ))}
                <li>
                  {m.overall.promptsTotal} buyer questions, {totalAnswers} valid answers, collected {new Date(r.completedAt ?? r.createdAt).toUTCString().slice(0, 16)} (US,
                  English).
                </li>
                <li>Site analysis, competitor discovery and cited-page checks powered by Context.dev.</li>
              </ul>
            </div>
            <div className="card p-6">
              <h3 className="font-semibold">How the score works</h3>
              <p className="mt-3 text-muted">
                AI Visibility Score = {SCORE_WEIGHTS.mention * 100}% mention rate + {SCORE_WEIGHTS.sov * 100}% share of voice (relative to the leader) +{" "}
                {SCORE_WEIGHTS.citation * 100}% citation rate + {SCORE_WEIGHTS.sentiment * 100}% sentiment + {SCORE_WEIGHTS.tech * 100}% technical checks. Engines are weighted
                equally.
              </p>
              <h3 className="mt-5 font-semibold">Caveats</h3>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-muted">
                <li>AI answers vary between runs. In published studies the same brand list repeated less than 1% of the time, so we report how often you appear, not a rank.</li>
                <li>API answers can differ from what people see in apps; each engine above is labelled with how it was collected.</li>
                <li>This report measures AI answers at one point in time. It can&apos;t guarantee future answers.</li>
              </ul>
            </div>
          </div>
        </Section>

        {wl?.bookingUrl ? (
          <div className="card mb-16 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <p className="font-medium">Questions about this report? Talk to {wl.agencyName}.</p>
            <a href={wl.bookingUrl} className="btn-primary">
              Book a call
            </a>
          </div>
        ) : sample ? (
          <div className="no-print card mb-16 flex flex-col items-start justify-between gap-5 p-7 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">Get this report for your company</h2>
              <p className="mt-1 text-sm text-muted">
                Your buyers&apos; questions, your competitors, the same sections and every raw answer. {sample.proPrice} one-time, 7-day money-back guarantee.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href="/#check" className="btn-ghost">
                Run the free check first
              </Link>
              <Link href={sample.checkoutHref} className="btn-primary">
                Get my Pro Report · {sample.proPrice}
              </Link>
            </div>
          </div>
        ) : !wl ? (
          <div className="no-print card mb-16 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <p className="text-sm">
              {isPro
                ? "Your free re-run is available from day 7 to day 60 after your report. Start it from the re-run panel at the top of this page."
                : "Want the outreach list, fact-check and fix kit?"}
            </p>
            {!isPro && upgradeHref && (
              <Link href={upgradeHref} className="btn-primary">
                {upgradeLabel ?? "Get the Pro Report"}
              </Link>
            )}
          </div>
        ) : null}
        {wl && wl.showPoweredBy && <p className="mb-10 text-center text-xs text-muted">Powered by WhyThem</p>}
      </div>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <p className="text-xs text-muted">{sub}</p>
    </div>
  );
}

function Locked({ text, href, inline }: { text: string; href?: string; inline?: boolean }) {
  return (
    <div className={`${inline ? "m-3" : "mt-6"} flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line bg-stone-50 p-4 text-sm`}>
      <span className="flex items-center gap-2 text-muted">
        <IconLock className="h-4 w-4" />
        {text}
      </span>
      {href && (
        <Link href={href} className="btn-link">
          Upgrade
        </Link>
      )}
    </div>
  );
}

function FixKitView({ kit }: { kit: NonNullable<ViewReport["fixkit"]> }) {
  const faqText = kit.faq.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n");
  const cp = kit.comparisonPage;
  const compText = cp
    ? `# ${cp.h1}\n\n${cp.intro}\n\n| Feature | Us | Them |\n|---|---|---|\n${cp.rows.map((r) => `| ${r.feature} | ${r.us} | ${r.them} |`).join("\n")}\n\n## Who should choose which\n${cp.whoShouldChoose}\n\n${cp.faq.map((f) => `**${f.q}**\n${f.a}`).join("\n\n")}`
    : "";
  return (
    <div className="space-y-6">
      <Asset title="FAQ answering your buyers' questions" text={faqText} />
      {kit.faqJsonLd && <Asset title="FAQPage structured data (optional)" text={kit.faqJsonLd} mono />}
      {compText && <Asset title="Comparison page outline" text={compText} />}
      {kit.factsPage && <Asset title="“At a glance” facts page" text={kit.factsPage} />}
      {kit.pitchEmails.map((e, i) => (
        <Asset key={i} title={`Pitch email: ${e.to}`} text={`Subject: ${e.subject}\n\n${e.body}`} />
      ))}
      {kit.redditGuide.length > 0 && <Asset title="Reddit participation guide" text={kit.redditGuide.map((x) => `• ${x}`).join("\n")} />}
      {(kit.contentPlan ?? []).length > 0 && (
        <Asset
          title="4-week social & community content plan"
          text={[1, 2, 3, 4]
            .map(
              (w) =>
                `WEEK ${w}\n` +
                (kit.contentPlan ?? [])
                  .filter((c) => c.week === w)
                  .map((c) => `• ${c.channel}: ${c.title}\n  ${c.angle}${c.question ? `\n  Targets: "${c.question}"` : ""}`)
                  .join("\n"),
            )
            .join("\n\n")}
        />
      )}
    </div>
  );
}

function Asset({ title, text, mono }: { title: string; text: string; mono?: boolean }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium">{title}</h3>
        <CopyButton text={text} />
      </div>
      <pre tabIndex={0} className={`mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-stone-50 p-4 text-xs leading-relaxed ${mono ? "font-mono" : "font-sans"}`}>
        {text}
      </pre>
    </div>
  );
}
