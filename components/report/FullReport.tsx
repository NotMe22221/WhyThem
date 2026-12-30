import Link from "next/link";
import type { ViewReport } from "@/lib/view";
import { pct } from "@/lib/view";
import { EVIDENCE } from "@/lib/analysis/recommendations";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import { SCORE_WEIGHTS } from "@/lib/analysis/scoring";
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";
import { GUARANTEE } from "@/lib/guarantee";
import { SUPPORT_EMAIL } from "@/lib/site";
import {
  answersLink,
  brandedSentence,
  headlineNumbers,
  factCheckCopy,
  headlineSentence,
  pitchFor,
  pts,
  reportExtras,
  scoreParts,
  sortEngines,
  type AnswerStats,
  type AnswersFilter,
  type OutreachRow,
  engineCountLabel,
} from "@/lib/report-numbers";
import { Bar, Cell, Light, ScoreDial, Section, TableRegion, cellColor, engineLabel, engineShort } from "./parts";
import { ReportNav } from "@/components/app/ReportNav";
import { IconAlert, IconArrow, IconCheck, IconChevron, IconDownload, IconLock, IconShare, IconX } from "@/components/app/icons";
import { CopyButton } from "./CopyButton";
import { PrintButton } from "./PrintButton";
import { PrintExpand } from "./PrintExpand";
import { ShareBar } from "@/components/ShareBar";
import { Changes } from "./Changes";
import { intentLabel } from "@/components/app/checkout-parts";
import { startHere, type StartAction } from "@/lib/start-here";
import { comparisonText, faqText, fixPrompts } from "@/lib/fix-prompt";

const NAV: [string, string][] = [
  ["summary", "Scorecard"],
  ["start-here", "Start here"],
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
  fixesMdHref,
  sample,
  isOwner = false,
  isRerun = false,
  stats,
  dfyHref,
  dfyTaken = false,
  hasRerun = false,
}: {
  /** Public sample: prospects see a buy card instead of customer-only instructions. */
  sample?: { proPrice: string; checkoutHref: string };
  r: ViewReport;
  upgradeHref?: string;
  planHref?: string;
  shareUrl?: string;
  /** /r/<id>/answers with the viewer's token (?t= or ?s=): every number links to a filtered view of it. */
  answersHref?: string;
  upgradeLabel?: string;
  pdfHref?: string;
  /** "Download fixes (.md)": /api/report/<id>/fixes with the viewer's token. Paid reports only. */
  fixesMdHref?: string;
  previous?: ViewReport;
  rerun?: React.ReactNode;
  /** The buyer's own link (?t=), not a shared (?s=) view. */
  isOwner?: boolean;
  /** This report is the included re-run of an earlier one. */
  isRerun?: boolean;
  /** Branded / unbranded answer tallies (lib/report-stats); without them the headline uses the stored question table. */
  stats?: AnswerStats | null;
  /** Pro to Done-for-you upgrade (only when the checkout would accept it: lib/report-stats dfyOffer). */
  dfyHref?: string;
  /** A Done-for-you order already covers this report: say it's under way instead of offering it. */
  dfyTaken?: boolean;
  /** The owner has a re-run to start (rerunStatus early or available): only then promise it. */
  hasRerun?: boolean;
}) {
  const m = r.metrics;
  const brand = m.site.brandName;
  const engines = sortEngines(m.usableEngines);
  const allEngines = sortEngines(Object.keys(m.engines));
  const x = reportExtras(m);
  const h = headlineNumbers(m, stats);
  const lead = headlineSentence(h, brand);
  const brandedLine = brandedSentence(h);
  const score = scoreParts(m);
  const ans = (f: AnswersFilter = {}) => answersLink(answersHref, f);
  const agency = r.whiteLabel?.agencyName || "your agency";
  /**
   * Promise the re-run only when there is one to start (rerunStatus early or available): never to a shared viewer, on a
   * re-run, a Snapshot without the add-on, an agency report, the sample, or once it's used or the window has closed.
   */
  const rerunPromise = hasRerun && isOwner && !isRerun && !r.whiteLabel && !sample;
  const unbranded = m.prompts.filter((p) => p.intent !== "branded");
  const branded = m.prompts.filter((p) => p.intent === "branded");
  const rivals = m.brands.filter((b) => !b.isTarget);
  const me = m.brands.find((b) => b.isTarget);
  const maxSov = Math.max(...m.brands.map((b) => b.sov), 0.0001);
  const isPro = r.kind === "pro";
  const wl = r.whiteLabel;
  const brandColor = wl?.primaryColor ?? m.site.primaryColor ?? "#0f766e";
  const totalAnswers = m.overall.answersTotal;
  const siteRead = m.site.usedContextDev || m.site.pages.length > 0 || Number(m.site.urlInventory.total ?? 0) > 0;
  // White-label: the agency sells the full audit, so locks point to the agency, never to WhyThem's Pro Report.
  const lockCta = wl
    ? wl.bookingUrl
      ? { href: wl.bookingUrl, label: `Ask ${agency}` }
      : wl.contactEmail
        ? { href: `mailto:${wl.contactEmail}`, label: `Email ${agency}` }
        : undefined
    : upgradeHref
      ? { href: upgradeHref, label: "Upgrade" }
      : undefined;
  const lockText = (what: string, pro: string) => (wl ? `${what}: available in the full audit. Ask ${agency}.` : pro);
  const outreach = x.outreach;
  const shownOutreach = isPro ? outreach : outreach.slice(0, 8);
  const pitches = r.fixkit ? pitchFor(shownOutreach, r.fixkit.pitchEmails) : new Map<string, number>();
  /** A quote's full answers: the question it came from, on that engine. */
  const quoteHref = (prompt: string, engine: string) => {
    const p = m.prompts.find((x) => x.text === prompt);
    return p ? ans({ q: p.id, engine }) : undefined;
  };
  const brandName = (k: string) => (k === "target" ? brand : (m.brands.find((b) => b.key === k)?.name ?? k));
  const dfy =
    dfyHref && isPro && !wl ? (
      <DfyCard href={dfyHref} brand={brand} rival={rivals[0]?.name} pages={dfyTargets(outreach)} />
    ) : null;
  const dfyNote =
    !dfy && dfyTaken && isOwner && !wl ? (
      <div className="no-print card bg-stone-50 p-5 text-sm">
        <p className="font-semibold">Your Done-for-you order is in progress</p>
        <p className="mt-1 text-muted">We deliver within 7 days of purchase. Reply to your order email with any questions.</p>
      </div>
    ) : null;
  const facts = factCheckCopy(x.factErrors);
  const firstSteps = startHere(r, { planHref });
  const nav = firstSteps.length ? NAV : NAV.filter(([id]) => id !== "start-here");
  // Paid reports: every fix as a self-contained prompt for an AI coding/writing agent (lib/fix-prompt). Free checks: none.
  const prompts = fixPrompts(r, h);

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
              {engineCountLabel(engines)} · {m.overall.promptsTotal} buyer questions · {totalAnswers} AI answers analysed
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
                channels={wl ? ["copy", "email"] : undefined}
                url={shareUrl}
                title={`${brand}: AI visibility report`}
                text={`Our AI visibility report for ${brand}${wl ? "" : " from WhyThem"}: who ChatGPT, Gemini and Perplexity recommend, and what to fix.`}
              />
            </details>
            <div className="hidden items-center gap-3 sm:flex">
              <span className="text-sm text-muted">Share</span>
              <ShareBar
                channels={wl ? ["copy", "email"] : undefined}
                url={shareUrl}
                title={`${brand}: AI visibility report`}
                text={`Our AI visibility report for ${brand}${wl ? "" : " from WhyThem"}: who ChatGPT, Gemini and Perplexity recommend, and what to fix.`}
              />
            </div>
          </div>
        )}
      </div>
      <ReportNav items={previous ? [["changes", previous.kind === "snapshot" && isPro ? "Since your Snapshot" : "What changed"], ...nav] : nav} chromeless={!!wl} />

      <div className="mx-auto max-w-6xl px-5">
        {rerun && <div className="pb-10 pt-8">{rerun}</div>}
        {previous && <Changes now={r} before={previous} isOwner={isOwner} shareUrl={shareUrl} />}
        {/* 1. Scorecard */}
        <Section n={1} id="summary" title="Executive scorecard">
          <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
            <div className="card flex flex-col items-center p-6">
              <ScoreDial score={r.score} grade={m.grade} />
              <p className="mt-3 text-center text-xs text-muted">AI Visibility Score</p>
              <details className="group mt-4 w-full text-sm">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1.5 font-medium underline decoration-line underline-offset-4 [&::-webkit-details-marker]:hidden">
                  How we got {r.score}
                  <IconChevron className="h-4 w-4 text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                </summary>
                <ul className="mt-3 space-y-2.5 text-xs">
                  {score.parts.map((p) => (
                    <li key={p.key}>
                      <div className="flex justify-between gap-2">
                        <span className="font-medium">{p.label}</span>
                        <span className="shrink-0 tabular-nums">
                          {pts(p.points)} <span className="text-muted">of {p.max}</span>
                        </span>
                      </div>
                      <p className="text-muted">{p.detail}</p>
                    </li>
                  ))}
                  <li className="flex justify-between border-t border-line pt-2 font-semibold">
                    <span>Total (rounded)</span>
                    <span className="tabular-nums">
                      {score.total} <span className="font-normal text-muted">of 100</span>
                    </span>
                  </li>
                </ul>
                <p className="mt-2 text-xs text-muted">
                  Same formula and weights as in{" "}
                  <a href="#method" className="underline">
                    Method
                  </a>
                  . Engines are weighted equally.
                </p>
              </details>
            </div>
            <div className="card min-w-0 p-6">
              {lead ? (
                <>
                  <h3 className="text-xl font-semibold leading-snug">{lead}</h3>
                  {brandedLine && <p className="mt-2 text-sm text-muted">{brandedLine}</p>}
                  <p className="mt-4 text-sm leading-relaxed text-muted">
                    {r.summary.headline && <span className="font-medium text-foreground">{r.summary.headline.replace(/\.?\s*$/, ".")} </span>}
                    {r.summary.summary}
                  </p>
                </>
              ) : (
                <>
                  <h3 className="text-xl font-semibold leading-snug">{r.summary.headline}</h3>
                  <p className="mt-3 text-sm leading-relaxed text-muted">{r.summary.summary}</p>
                </>
              )}
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <Kpi
                  label="Mentioned in"
                  value={pct(m.overall.mentionRate)}
                  sub={
                    <>
                      of AI answers. Average of the per-engine rates (each engine weighted equally). Raw:{" "}
                      {ans({ brand: "target" }) ? (
                        <a href={ans({ brand: "target" })} className="underline underline-offset-2">
                          {h.raw.mentioned} of {h.raw.answers} answers
                        </a>
                      ) : (
                        `${h.raw.mentioned} of ${h.raw.answers} answers`
                      )}
                      .
                    </>
                  }
                />
                <Kpi label="Share of voice" value={pct(m.overall.sov)} sub={`vs ${rivals[0]?.name ?? "leader"} ${pct(rivals[0]?.sov)}`} />
                {h.unbranded && h.branded ? (
                  <Kpi
                    label="Questions won"
                    value={`${h.unbranded.won}/${h.unbranded.questions}`}
                    sub={`that don't name you (most-mentioned brand). Plus ${h.branded.won} of ${h.branded.questions} that do.`}
                  />
                ) : (
                  <Kpi label="Questions won" value={`${m.overall.promptsWon}/${m.overall.promptsTotal}`} sub="most-mentioned brand" />
                )}
              </div>
            </div>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-3">
            {allEngines.map((e) => {
              const em = m.engines[e];
              const ok = em.available && em.answers > 0;
              const href = ok ? ans({ engine: e }) : undefined;
              const body = (
                <>
                  <div className="flex items-center justify-between">
                    <p className="min-w-0 text-sm font-medium leading-tight">{engineLabel(e)}</p>
                    {ok ? <Light rate={em.mentionRate} /> : null}
                  </div>
                  {ok ? (
                    <>
                      <p className="mt-2 text-xl font-semibold sm:text-2xl">{pct(em.mentionRate)}</p>
                      <p className="text-xs leading-snug text-muted">
                        mentioned in {Math.round(em.mentionRate * em.answers)} of {em.answers} answers · range {pct(em.ci[0])}–{pct(em.ci[1])}
                      </p>
                      {href && (
                        <p className="no-print mt-2 text-xs font-medium">
                          See the {em.answers} answers <IconArrow className="ml-0.5 inline h-3 w-3 align-[-1px]" />
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-muted">
                      {em.noResultCount > 0 && em.answers === 0
                        ? "No AI Overview shown for these questions."
                        : rerunPromise
                          ? "Temporarily unavailable. Included in your re-run."
                          : "Not collected in this run (the engine was unavailable)."}
                    </p>
                  )}
                </>
              );
              return href ? (
                <a key={e} href={href} className="card block min-w-0 p-3 transition-colors hover:border-line-strong sm:p-4">
                  {body}
                </a>
              ) : (
                <div key={e} className="card min-w-0 p-3 sm:p-4">
                  {body}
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
                  .map((b) => {
                    const href = ans({ brand: b.key });
                    const name = b.isTarget ? `${brand} (you)` : b.name;
                    return (
                      <li key={b.key} className="flex items-center gap-3 text-sm">
                        <span className={`w-32 min-w-0 leading-tight ${b.isTarget ? "font-semibold" : "truncate font-medium"}`}>
                          {href ? (
                            <a href={href} className="underline decoration-line underline-offset-2 hover:decoration-foreground">
                              {name}
                            </a>
                          ) : (
                            name
                          )}
                        </span>
                        <Bar value={b.mentionRate} highlight={b.isTarget} />
                        <span className="w-14 text-right text-muted">{pct(b.mentionRate)}</span>
                      </li>
                    );
                  })}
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

        {/* Start here this week: plan task #1 and two concrete next steps (lib/start-here). Unnumbered, so the
            "section 5" references in the fixes' how-to text keep pointing at the right sections. */}
        <StartHere actions={firstSteps} owner={isOwner && !sample} />

        {/* 2. What AI says */}
        <Section n={2} id="about-you" title="What AI says about you" intro="Verbatim quotes from the answers. Where an engine never mentioned you, we show what it said instead.">
          <div className="grid gap-4 md:grid-cols-2">
            {m.quotes.aboutYou.map((q, i) => (
              <figure key={i} className="card p-5">
                <figcaption className="text-xs text-muted">
                  {engineLabel(q.engine)} · asked &ldquo;{q.prompt}&rdquo;
                </figcaption>
                <blockquote className="mt-3 text-sm leading-relaxed">&ldquo;{q.quote}&rdquo;</blockquote>
                <QuoteLink href={quoteHref(q.prompt, q.engine)} />
                <p className={`mt-3 text-xs ${q.sentiment >= 0.35 ? "text-emerald-700" : q.sentiment < -0.15 ? "text-red-700" : "text-muted"}`}>
                  Tone: {q.sentiment >= 0.35 ? "positive" : q.sentiment < -0.15 ? "negative" : "neutral"}
                </p>
              </figure>
            ))}
            {m.quotes.insteadOfYou.map((q, i) => (
              <figure key={`i${i}`} className="card border-dashed p-5">
                <figcaption className="text-xs text-muted">
                  {engineLabel(q.engine)} never mentioned {brand}. Asked &ldquo;
                  {q.prompt}&rdquo;, it said:
                </figcaption>
                <blockquote className="mt-3 text-sm leading-relaxed">&ldquo;{q.quote}&rdquo;</blockquote>
                <QuoteLink href={quoteHref(q.prompt, q.engine)} />
              </figure>
            ))}
          </div>
          {isPro ? (
            <div className="mt-8">
              <h3 className="font-semibold">Facts AI gets wrong</h3>
              <p className="mt-1 text-sm text-muted">{facts.intro}</p>
              {x.factErrors.length ? (
                <ul className="mt-3 grid gap-3 md:grid-cols-2">
                  {x.factErrors.map((f, i) => {
                    const src = f.siteUrl ?? f.sourceUrl ?? "";
                    return (
                      <li key={i} className="card min-w-0 p-4 text-sm">
                        <p className="text-xs font-medium text-muted">What AI said · {engineShort(f.engine)}</p>
                        <p className="mt-1">{f.claim}</p>
                        <p className="mt-3 text-xs font-medium text-muted">{f.siteQuote ? "What your site says" : facts.paraphraseLabel}</p>
                        {f.siteQuote ? <blockquote className="mt-1 border-l-2 border-line-strong pl-3">&ldquo;{f.siteQuote}&rdquo;</blockquote> : <p className="mt-1">{f.truth}</p>}
                        {src && (
                          <a href={src} className="mt-1 inline-block break-all text-xs text-muted underline" target="_blank" rel="noreferrer">
                            {src.replace(/^https?:\/\/(www\.)?/, "")}
                          </a>
                        )}
                        {f.siteQuote && f.truth && <p className="mt-2 text-xs text-muted">{f.truth}</p>}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">We didn&apos;t find claims that your site contradicts.</p>
              )}
              {x.unconfirmedClaims.length > 0 && (
                <div className="mt-6">
                  <h3 className="font-semibold">Claims AI makes that your site doesn&apos;t confirm</h3>
                  <p className="mt-1 text-sm text-muted">
                    Not wrong, just not stated on your site. If a claim is true, state it on your site so AI can quote you; if it&apos;s false, say what is true.
                  </p>
                  <ul className="mt-3 space-y-2 text-sm">
                    {x.unconfirmedClaims.map((c, i) => (
                      <li key={i} className="card min-w-0 p-3">
                        {c.claim} <span className="text-xs text-muted">· {engineShort(c.engine)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <Locked cta={lockCta} text={lockText("Fact-check of what AI says about you", "Fact-check of what AI says about you is included in the Pro Report.")} />
          )}
        </Section>

        {/* 3. Who wins */}
        <Section
          n={3}
          id="instead"
          title="Who gets recommended instead"
          intro="Share of voice = a brand's mentions as a share of all tracked-brand mentions. Per-engine columns show how often each brand appears in that engine's answers; click a name or a number to read those answers."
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
                        {ans({ brand: b.key }) ? (
                          <a href={ans({ brand: b.key })} className="block truncate underline decoration-line underline-offset-2 hover:decoration-foreground sm:inline">
                            {b.name}
                          </a>
                        ) : (
                          <span className="block truncate sm:inline">{b.name}</span>
                        )}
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
                          {ans({ brand: b.key, engine: e }) ? (
                            <a
                              href={ans({ brand: b.key, engine: e })}
                              className="underline decoration-line underline-offset-2 hover:decoration-foreground"
                              aria-label={`${b.name} on ${engineLabel(e)}: ${pct(b.perEngine[e])} of answers. See them`}
                            >
                              {pct(b.perEngine[e])}
                            </a>
                          ) : (
                            pct(b.perEngine[e])
                          )}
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
          intro={
            <>
              Each cell shows how many of that engine&apos;s answers mentioned you (mentioned / answers)
              {answersHref ? "; click it to read exactly those answers" : ""}. The winner is the brand mentioned most across all engines.
              {branded.length > 0 && " Questions that name you are listed separately: AI almost always mentions you there, so wins on them are expected."}
            </>
          }
        >
          {answersHref && (
            <p className="no-print -mt-2 mb-4 text-sm">
              <a href={answersHref} className="font-medium underline underline-offset-4">
                Read every raw AI answer and its sources <IconArrow className="ml-1 inline h-3.5 w-3.5 align-[-2px]" />
              </a>
            </p>
          )}
          {/* Phones: one card per question with linked engine chips (nothing scrolls sideways). */}
          <div className="space-y-6 sm:hidden">
            {[
              {
                title: unbranded.length && branded.length ? "Questions that don't name you" : null,
                rows: unbranded,
              },
              { title: "Questions that name you", rows: branded },
            ]
              .filter((g) => g.rows.length)
              .map((g) => (
                <div key={g.title ?? "all"}>
                  {g.title && <h3 className="mb-2 text-sm font-semibold">{g.title}</h3>}
                  <ul className="space-y-3">
                    {g.rows.map((p) => (
                      <li key={p.id} className="card min-w-0 p-4">
                        <p className="text-sm leading-snug">
                          {ans({ q: p.id }) ? (
                            <a href={ans({ q: p.id })} className="underline decoration-line underline-offset-2">
                              {p.text}
                            </a>
                          ) : (
                            p.text
                          )}
                        </p>
                        <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                          <span className="badge font-normal">{intentLabel(p.intent)}</span>
                          <span>
                            Winner: <Winner p={p} brand={brand} />
                          </span>
                        </p>
                        <ul className="mt-3 grid grid-cols-2 gap-1.5">
                          {engines.map((e) => {
                            const c = p.perEngine[e];
                            const n = c?.total ?? 0;
                            const href = n ? ans({ q: p.id, engine: e }) : undefined;
                            const val = !c ? "—" : n === 0 && c.noResult ? "no AIO" : n === 0 ? "—" : `${c.mentioned}/${n}`;
                            const cls = "flex min-h-11 items-center justify-between gap-2 rounded-md px-2.5 text-xs";
                            return (
                              <li key={e}>
                                {href ? (
                                  <a
                                    href={href}
                                    className={`${cls} underline-offset-2 hover:underline`}
                                    style={{
                                      background: cellColor(c!.mentioned, n),
                                    }}
                                  >
                                    <span className="truncate">{engineShort(e)}</span>
                                    <span className="font-mono">{val}</span>
                                  </a>
                                ) : (
                                  <span className={`${cls} bg-stone-50 text-muted`}>
                                    <span className="truncate">{engineShort(e)}</span>
                                    <span className="font-mono">{val}</span>
                                  </span>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </div>
          <TableRegion label="Question-by-question evidence" className="hidden sm:block">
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
              {[
                {
                  title: unbranded.length && branded.length ? "Questions that don't name you" : null,
                  rows: unbranded,
                },
                {
                  title: "Questions that name you (wins here are expected)",
                  rows: branded,
                },
              ]
                .filter((g) => g.rows.length)
                .map((g) => (
                  <tbody key={g.title ?? "all"}>
                    {g.title && (
                      <tr className="border-b border-line bg-stone-50">
                        <th colSpan={2 + engines.length} scope="colgroup" className="sticky left-0 p-3 text-left text-xs font-semibold">
                          {g.title} · {g.rows.length}
                        </th>
                      </tr>
                    )}
                    {g.rows.map((p) => (
                      <tr key={p.id} id={`row-${p.id}`} className="border-b border-line/60 last:border-0">
                        <td className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] w-[11.5rem] min-w-[11.5rem] bg-white p-3 sm:w-auto sm:min-w-[16rem] sm:max-w-md">
                          {ans({ q: p.id }) ? (
                            <a href={ans({ q: p.id })} className="block leading-snug underline decoration-line underline-offset-2 hover:decoration-foreground">
                              {p.text}
                            </a>
                          ) : (
                            <span className="block leading-snug">{p.text}</span>
                          )}
                          <span className="badge mt-1.5 font-normal">{intentLabel(p.intent)}</span>
                        </td>
                        <td className="p-3 text-sm">
                          <Winner p={p} brand={brand} />
                        </td>
                        {engines.map((e) => {
                          const c = p.perEngine[e];
                          return (
                            <td key={e} className="p-3 text-center">
                              {c ? (
                                c.total === 0 && c.noResult ? (
                                  <span className="text-xs text-muted">no AIO</span>
                                ) : (
                                  <Cell
                                    k={c.mentioned}
                                    n={c.total}
                                    href={c.total ? ans({ q: p.id, engine: e }) : undefined}
                                    label={`${engineLabel(e)}: mentioned you in ${c.mentioned} of ${c.total} answers. Read them`}
                                  />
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
                ))}
            </table>
          </TableRegion>
          <p className="mt-3 text-xs text-muted">
            <span className="font-mono">—</span> not answered: the engine was unavailable or gave no answer for this question. &ldquo;no AIO&rdquo;: Google showed no AI Overview
            for this search. Neither is counted in any rate.
          </p>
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
            <div className="min-w-0">
              <h3 className="mb-3 font-semibold">Outreach list: pages AI cites that leave you out</h3>
              {/* Phones: cards. */}
              <ul className="space-y-3 sm:hidden">
                {shownOutreach.map((o) => (
                  <li key={o.url} className="card min-w-0 p-4 text-sm">
                    <a href={o.url} target="_blank" rel="noreferrer" className="break-words font-medium underline decoration-line underline-offset-2">
                      {o.title || o.domain}
                    </a>
                    <p className="mt-0.5 text-xs text-muted">
                      {o.domain} · {SOURCE_LABELS[o.type as SourceType] ?? o.type}
                    </p>
                    {o.note && <span className="badge-warn mt-2 font-normal">{o.note}</span>}
                    <p className="mt-2 text-xs text-muted">
                      Cited <span className="whitespace-nowrap">{o.citations}×</span> by {sortEngines(o.engines).map(engineShort).join(", ")}
                      {o.competitorsMentioned.length > 0 && <> · names {o.competitorsMentioned.slice(0, 3).map(brandName).join(", ")}</>}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      <span className="font-medium">{o.action}</span>
                      {pitches.has(o.url) && (
                        <a href={`#pitch-${pitches.get(o.url)}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">
                          Copy pitch
                        </a>
                      )}
                    </p>
                  </li>
                ))}
                {outreach.length === 0 && <li className="card p-4 text-sm text-muted">No frequently cited third-party pages left you out. Nice.</li>}
              </ul>
              <TableRegion label="Pages AI cites: outreach list" hint={false} className="hidden min-w-0 sm:block">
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
                    {shownOutreach.map((o) => (
                      <tr key={o.url} className="border-b border-line/60 last:border-0 align-top">
                        <td className="sticky left-0 z-[1] shadow-[inset_-1px_0_0_var(--line)] w-[11rem] min-w-[11rem] bg-white p-3 sm:w-auto sm:max-w-xs">
                          <a href={o.url} target="_blank" rel="noreferrer" className="font-medium underline decoration-line underline-offset-2 hover:decoration-foreground">
                            {o.title || o.domain}
                          </a>
                          <p className="text-xs text-muted">
                            {o.domain} · {SOURCE_LABELS[o.type as SourceType] ?? o.type}
                          </p>
                          {o.note && <span className="badge-warn mt-1.5 font-normal">{o.note}</span>}
                        </td>
                        <td className="p-3 text-xs">{o.competitorsMentioned.slice(0, 3).map(brandName).join(", ") || "—"}</td>
                        <td className="p-3 text-xs text-muted">
                          {sortEngines(o.engines).map(engineShort).join(", ")} <span className="whitespace-nowrap">({o.citations}×)</span>
                        </td>
                        <td className="p-3 text-xs font-medium">
                          {o.action}
                          {pitches.has(o.url) && (
                            <a href={`#pitch-${pitches.get(o.url)}`} className="mt-1 block font-normal underline underline-offset-2">
                              Copy pitch
                            </a>
                          )}
                        </td>
                      </tr>
                    ))}
                    {outreach.length === 0 && (
                      <tr>
                        <td className="p-4 text-sm text-muted" colSpan={4}>
                          No frequently cited third-party pages left you out. Nice.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </TableRegion>
              {!isPro && outreach.length > 8 && (
                <Locked cta={lockCta} text={lockText(`${outreach.length - 8} more pages`, `${outreach.length - 8} more pages in the Pro Report.`)} />
              )}
            </div>
          </div>
          {x.competitorPages.length > 0 && (
            <div className="mt-10">
              <h3 className="font-semibold">Competitor pages AI trusts: study these, don&apos;t pitch them</h3>
              <p className="mt-1 max-w-3xl text-sm text-muted">
                Your competitors&apos; own pages that AI keeps citing. They won&apos;t list you, but they show what AI quotes: the claims, numbers and comparisons it finds there
                and not on your site.
              </p>
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {x.competitorPages.map((c) => (
                  <li key={c.url} className="card flex min-w-0 flex-col gap-1 p-4 text-sm">
                    <a href={c.url} target="_blank" rel="noreferrer" className="break-words font-medium underline decoration-line underline-offset-2">
                      {c.title || c.domain}
                    </a>
                    <p className="text-xs text-muted">
                      {c.brand} · {c.domain} · cited <span className="whitespace-nowrap">{c.citations}×</span>
                      {c.engines.length > 0 && <> by {sortEngines(c.engines).map(engineShort).join(", ")}</>}
                    </p>
                    <p className="mt-1 text-xs font-medium">See what they say that you don&apos;t</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {(dfy ?? dfyNote) && <div className="mt-8">{dfy ?? dfyNote}</div>}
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
            <p className="card p-5 text-sm text-muted">
              {x.fixkitPending ? (
                "Your fix kit is still being drafted and will appear here automatically (usually within a few hours)."
              ) : wl ? (
                `The fix kit couldn't be drafted for this report. Ask ${agency} for the drafts.`
              ) : !SUPPORT_EMAIL ? (
                "The fix kit couldn't be drafted for this report. Reply to your report email and we'll draft it for you."
              ) : (
                <>
                  The fix kit couldn&apos;t be drafted for this report. Email{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="underline">
                    {SUPPORT_EMAIL}
                  </a>{" "}
                  and we&apos;ll draft it for you.
                </>
              )}
            </p>
          ) : (
            <Locked
              cta={lockCta}
              text={lockText(
                "Drafted FAQ, comparison page, facts page and pitch emails",
                "Drafted FAQ, comparison page, facts page and pitch emails are included in the Pro Report.",
              )}
            />
          )}
          {dfy && <div className="mt-8">{dfy}</div>}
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
          {fixesMdHref && r.fixes.length > 0 && (
            <div className="no-print mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted">Every fix has a ready-made prompt for Claude, ChatGPT, Cursor, Claude Code or Codex.</p>
              <a href={fixesMdHref} download className="btn-ghost btn-sm shrink-0 self-start sm:self-auto">
                <IconDownload className="h-4 w-4 text-muted" /> Download fixes (.md)
              </a>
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
                        {prompts[f.id] && (
                          <div className="no-print mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3">
                            <CopyButton text={prompts[f.id]} label="Copy as AI-agent prompt" />
                            <span className="text-xs text-muted">Paste it into Claude, ChatGPT, Cursor, Claude Code or Codex.</span>
                          </div>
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

        {wl ? (
          // White-label: always end with the agency's call to action (booking link, else email), like the PDF.
          (wl.bookingUrl || wl.contactEmail) && (
            <div className="card mb-16 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
              <p className="font-medium">Questions about this report? Talk to {agency}.</p>
              <a href={wl.bookingUrl || `mailto:${wl.contactEmail}`} className="btn-primary">
                {wl.bookingUrl ? "Book a call" : `Email ${agency}`}
              </a>
            </div>
          )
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
        ) : !isOwner ? (
          // Shared (?s=) viewer: a colleague or a LinkedIn click. Show them how to get their own.
          <div className="no-print card mb-16 flex flex-col items-start justify-between gap-5 p-7 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-semibold tracking-tight">This report was made with WhyThem</h2>
              <p className="mt-1 text-sm text-muted">See who AI recommends instead of you: free 60-second check, no sign-up.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Link href="/sample" className="btn-ghost">
                See a sample report
              </Link>
              <Link href="/#check" className="btn-primary">
                Run the free check
              </Link>
            </div>
          </div>
        ) : isPro && rerunPromise ? (
          <div className="no-print card mb-16 p-6 text-sm">
            Your free re-run is available from day 7 to day 60 after your report. Start it from the re-run panel at the top of this page.
          </div>
        ) : !isPro && upgradeHref ? (
          <div className="no-print card mb-16 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <p className="text-sm">Want the outreach list, fact-check and fix kit?</p>
            <Link href={upgradeHref} className="btn-primary">
              {upgradeLabel ?? "Get the Pro Report"}
            </Link>
          </div>
        ) : (
          <div className="mb-16" />
        )}
        {wl && wl.showPoweredBy && <p className="mb-10 text-center text-xs text-muted">Powered by WhyThem</p>}
      </div>
    </div>
  );
}

/** The pages a Done-for-you order would pitch: list, review and editorial pages (no vendor's own list), up to 5, by title. */
function dfyTargets(outreach: OutreachRow[]): string[] {
  const pitchable = new Set(["listicle", "review", "news", "social", "qa"]);
  const short = (t: string) => (t.length > 48 ? `${t.slice(0, 46).trimEnd()}…` : t);
  return [...new Set(outreach.filter((o) => !o.note && pitchable.has(o.type)).map((o) => short(o.title || o.domain)))].slice(0, 5);
}

/**
 * "Start here this week": up to three first actions, the first being task 1 of the action plan. Owners get "this week"
 * wording; shared viewers (a colleague, an agency's client) and the sample get neutral wording. Never an upsell.
 */
function StartHere({ actions, owner }: { actions: StartAction[]; owner: boolean }) {
  if (!actions.length) return null;
  return (
    <section id="start-here" aria-labelledby="start-here-title" className="scroll-mt-12 border-t border-line py-12 sm:py-14">
      <p className="eyebrow">{owner ? "Start here this week" : "Where to start"}</p>
      <h2 id="start-here-title" className="mt-1 text-2xl font-semibold tracking-tight">
        {actions.length === 1 ? "The first thing to do" : `The first ${actions.length === 2 ? "two" : "three"} things to do`}
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
        Picked from this report&apos;s own numbers. The first one is task 1 in the action plan{owner ? ", so ticking it off there keeps your team in step" : ""}.
      </p>
      <ol className="mt-6 grid gap-3 md:grid-cols-3">
        {actions.map((a, i) => (
          <li key={a.key} className={`card flex min-w-0 flex-col p-5 ${i === 0 ? "border-foreground/25" : ""}`}>
            <p className="flex items-center gap-2 text-xs text-muted">
              <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full font-mono text-xs ${i === 0 ? "bg-foreground text-white" : "bg-stone-100 text-foreground"}`}>{i + 1}</span>
              {i === 0 ? "Task 1 in the plan" : a.key === "pitch" ? "Outreach" : a.key === "fixkit" ? "Fix kit" : a.key === "gap" ? "Content gap" : a.key === "blocker" ? "Technical blocker" : "Review site"}
            </p>
            <h3 className="mt-3 font-semibold leading-snug [overflow-wrap:anywhere]">{a.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted [overflow-wrap:anywhere]">{a.why}</p>
            {a.how && <p className="mt-2 text-sm leading-relaxed [overflow-wrap:anywhere]">{a.how}</p>}
            <p className="no-print mt-auto pt-3">
              <a href={a.href} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
                {a.cta} <IconArrow className="h-3.5 w-3.5" />
              </a>
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function QuoteLink({ href }: { href?: string }) {
  if (!href) return null;
  return (
    <a href={href} className="no-print inline-flex min-h-11 items-center text-xs font-medium underline underline-offset-2">
      Read the full answers
    </a>
  );
}

function Winner({ p, brand }: { p: ViewReport["metrics"]["prompts"][number]; brand: string }) {
  if (!p.winner) return <span className="text-muted">—</span>;
  if (!p.winnerIsTarget) return <span>{p.winner}</span>;
  return (
    <span className="font-semibold text-accent">
      {brand}
      {p.intent === "branded" && <span className="ml-1 text-xs font-normal text-muted">(expected)</span>}
    </span>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-stone-50 p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      <p className="text-xs leading-snug text-muted">{sub}</p>
    </div>
  );
}

function Locked({ text, cta }: { text: string; cta?: { href: string; label: string } }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-line bg-stone-50 p-4 text-sm">
      <span className="flex items-center gap-2 text-muted">
        <IconLock className="h-4 w-4 shrink-0" />
        {text}
      </span>
      {cta &&
        (cta.href.startsWith("/") ? (
          <Link href={cta.href} className="btn-link">
            {cta.label}
          </Link>
        ) : (
          <a href={cta.href} className="btn-link">
            {cta.label}
          </a>
        ))}
    </div>
  );
}

/** Pro to Done-for-you: shown to the owner of a (non-white-label) Pro report, under the outreach list and the fix kit. */
function DfyCard({ href, brand, rival, pages }: { href: string; brand: string; rival?: string; pages: string[] }) {
  const what = rival ? `your ${brand} vs ${rival} page and FAQ` : "your comparison page and FAQ";
  const quoted = pages.map((p) => `\u201c${p}\u201d`);
  const pitch = quoted.length ? `, and pitch ${quoted.length === 1 ? quoted[0] : `${quoted.slice(0, -1).join(", ")} and ${quoted[quoted.length - 1]}`}` : "";
  return (
    <div className="no-print card flex flex-col gap-4 border-foreground/15 bg-stone-50 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 text-sm">
        <p className="font-semibold">Rather we do it?</p>
        <p className="mt-1 text-muted">
          We&apos;ll write {what}
          {pitch} within 7 days. Your Pro payment counts toward the price.
        </p>
        <p className="mt-1 text-xs text-muted">{GUARANTEE.dfy}</p>
      </div>
      <Link href={href} className="btn-primary shrink-0">
        See the price
      </Link>
    </div>
  );
}

function FixKitView({ kit }: { kit: NonNullable<ViewReport["fixkit"]> }) {
  const compText = comparisonText(kit);
  return (
    <div className="space-y-6">
      <Asset title="FAQ answering your buyers' questions" text={faqText(kit)} />
      {kit.faqJsonLd && <Asset title="FAQPage structured data (optional)" text={kit.faqJsonLd} mono />}
      {compText && <Asset id="fixkit-comparison" title="Comparison page outline" text={compText} />}
      {kit.factsPage && <Asset title="“At a glance” facts page" text={kit.factsPage} />}
      {kit.pitchEmails.map((e, i) => (
        <Asset key={i} id={`pitch-${i}`} title={`Pitch email: ${e.to}`} text={`Subject: ${e.subject}\n\n${e.body}`} />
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

function Asset({ title, text, mono, id }: { title: string; text: string; mono?: boolean; id?: string }) {
  return (
    <div id={id} className="card scroll-mt-28 p-5">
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
