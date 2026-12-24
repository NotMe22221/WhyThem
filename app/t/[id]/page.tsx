import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import type { Metadata } from "next";
import { ensureShareToken, getReport, reportAccess } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { pct } from "@/lib/view";
import { ProgressView } from "@/components/ProgressView";
import { ShareBar } from "@/components/ShareBar";
import { dollars, slotLine } from "@/lib/ladder";
import { getSlots } from "@/lib/slots";
import { appUrl } from "@/lib/env";
import { INDEPENDENCE } from "@/lib/seo";
import { lockedFixCount } from "@/lib/plan-free";
import { wilson } from "@/lib/analysis/scoring";
import { PricingCards } from "@/components/PricingCards";
import { Bar, ScoreDial, engineLabel } from "@/components/report/parts";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import { ResultEmailCapture } from "@/components/ResultEmailCapture";
import { GUARANTEE } from "@/lib/guarantee";
import { IconArrow, IconLock } from "@/components/app/icons";
import { privateTitle } from "@/components/report/meta";

export async function generateMetadata(props: PageProps<"/t/[id]">): Promise<Metadata> {
  return privateTitle(props, "free AI visibility check");
}

async function TeaserPageInner(props: PageProps<"/t/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  const s = typeof sp.s === "string" ? sp.s : null;
  await io();
  const r = await getReport(id);
  const access = r ? reportAccess(r, t, s) : null;
  if (!r || !access) notFound();
  const owner = access === "owner";

  if (r.status !== "complete" || !r.metrics) {
    return (
      <ProgressView
        estimate="Usually takes about a minute."
        emailed={owner && !!r.email}
        id={r.id}
        token={owner ? t! : s!}
        initial={r.progress ?? null}
        title={`Asking AI about ${r.domain}…`}
        domain={r.domain}
        kind="teaser"
        initialStatus={r.status}
      />
    );
  }

  const v = toView(r);
  const m = v.metrics;
  const slots = await getSlots();
  const brand = m.site.brandName;
  const rivals = m.brands.filter((b) => !b.isTarget).slice(0, 3);
  const me = m.brands.find((b) => b.isTarget);
  const quote = m.quotes.aboutYou[0] ?? null;
  const instead = m.quotes.insteadOfYou[0] ?? null;
  const asked = m.overall.answersTotal;
  const mentioned = Math.round(m.overall.mentionRate * asked);
  const nq = m.overall.promptsTotal;
  const [lo, hi] = asked > 0 ? wilson(mentioned, asked) : [0, 1];
  const lockedPages = m.outreach.length || m.sources.topUrls.length;
  const moreRivals = Math.max(0, m.brands.length - 1 - rivals.length);
  const moreFixes = lockedFixCount(v.fixes);
  // Only the owner's links carry the teaser token (it reuses their competitors and prefills their email at checkout).
  const own: Record<string, string> = owner ? { teaser: v.id, tt: t! } : {};
  const proHref = `/checkout?${new URLSearchParams({ tier: "pro", domain: v.domain, ...own })}`;
  const snapHref = `/checkout?${new URLSearchParams({ tier: "snapshot", domain: v.domain, ...own })}`;
  const dfyHref = `/checkout?${new URLSearchParams({ tier: "pro", dfy: "1", domain: v.domain, ...own })}`;
  const shareUrl = `${appUrl}/t/${v.id}?s=${encodeURIComponent(await ensureShareToken(r))}`;
  // Proof: show one real cited page you're missing from; the rest stay locked.
  const cited = m.outreach.length ? m.outreach.map((o) => ({ label: o.title || o.domain, domain: o.domain, type: o.type })) : m.sources.topUrls.map((u) => ({ label: u.title || u.domain, domain: u.domain, type: u.type }));
  const missingFrom = m.outreach.length;
  const engines = Object.keys(m.engines).map(engineLabel).join(" and ");
  const hook =
    mentioned === 0
      ? `We asked AI ${nq} questions your buyers ask. ${brand} wasn't mentioned once.`
      : `${brand} came up in ${mentioned} of ${asked} AI answers${rivals[0] ? `. ${rivals[0].name} came up in ${Math.round(rivals[0].mentionRate * asked)}` : ""}.`;
  const ctaHead = !rivals[0]
    ? "See the full picture across every AI engine."
    : me && me.mentionRate >= rivals[0].mentionRate
      ? `You're ahead in this quick check. See if that holds on every engine, and how to stay ahead of ${rivals[0].name}.`
      : `See exactly why AI picks ${rivals[0].name}, and how to take that spot.`;
  const quotes = [quote ? { ...quote, about: true } : null, instead ? { ...instead, about: false } : null].filter((q): q is NonNullable<typeof q> => !!q);
  const planHref = owner ? `/p/${v.id}?t=${encodeURIComponent(t!)}` : null;
  const bookingUrl = v.whiteLabel?.bookingUrl && /^https?:\/\//i.test(v.whiteLabel.bookingUrl) ? v.whiteLabel.bookingUrl : null;

  return (
    <div>
      {v.whiteLabel && <style>{".site-chrome{display:none}"}</style>}
      {v.demo && (
        <div className="bg-amber-50 px-5 py-2 text-center text-sm text-amber-900">Demo data: engine answers are synthetic because API keys aren&apos;t configured.</div>
      )}
      <div className="mx-auto max-w-5xl px-5 pb-20 pt-10 sm:pt-14">
        {/* 1. The answer */}
        <p className="text-sm text-muted">
          Free AI visibility check · <span className="font-medium text-foreground">{v.domain}</span>
        </p>
        <h1 className="mt-3 max-w-3xl text-[2rem] font-semibold leading-[1.15] tracking-tight text-balance sm:text-[2.5rem]">{hook}</h1>
        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-muted">
          Quick check: {nq} questions on {engines}. The full report asks 30–50 questions across 5+ engines.
        </p>

        <div className="mt-8 grid gap-4 md:grid-cols-[240px_1fr]">
          <div className="card flex items-center gap-5 p-5 md:flex-col md:justify-center md:gap-2 md:p-6">
            <ScoreDial score={v.score} grade={m.grade} size={132} />
            <p className="text-sm text-muted md:text-center md:text-xs">
              <span className="block font-medium text-foreground md:hidden">AI Visibility Score</span>
              <span className="hidden md:inline">AI Visibility Score (quick check)</span>
              <span className="md:hidden">From this quick check, out of 100.</span>
            </p>
          </div>
          <div className="card p-5 sm:p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-base font-semibold">How often AI mentioned each brand</h2>
              <p className="text-xs text-muted">Share of {asked} answers</p>
            </div>
            <ul className="mt-5 space-y-3.5">
              {[...rivals, ...(me ? [me] : [])]
                .sort((a, b) => b.mentionRate - a.mentionRate)
                .map((b) => (
                  <li key={b.key} className="grid grid-cols-[minmax(0,8.5rem)_1fr_3rem] items-center gap-3 text-sm sm:grid-cols-[minmax(0,10rem)_1fr_3.5rem]">
                    <span className={`truncate ${b.isTarget ? "font-semibold" : ""}`}>{b.isTarget ? `${brand} (you)` : b.name}</span>
                    <Bar value={b.mentionRate} highlight={b.isTarget} />
                    <span className={`text-right tabular-nums ${b.isTarget ? "font-semibold" : "text-muted"}`}>{pct(b.mentionRate)}</span>
                  </li>
                ))}
            </ul>
            {asked > 0 && (
              <p className="mt-5 border-t border-line pt-4 text-sm leading-relaxed text-muted">
                With only {asked} answers, {brand}&apos;s real mention rate could be anywhere from <span className="font-medium text-foreground tabular-nums">{pct(lo)}</span> to{" "}
                <span className="font-medium text-foreground tabular-nums">{pct(hi)}</span>. AI answers vary from run to run, so a quick check can&apos;t pin it down.
              </p>
            )}
          </div>
        </div>

        {/* 2. The one next step */}
        {!v.whiteLabel && (
          <section aria-labelledby="t-cta-h" className="mt-6 overflow-hidden rounded-xl border border-foreground/80 bg-white shadow-[0_1px_2px_rgba(20,22,26,0.04)]">
            <div className="grid gap-6 p-6 sm:p-7 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10">
              <div>
                <h2 id="t-cta-h" className="text-xl font-semibold leading-snug tracking-tight text-balance">
                  {ctaHead}
                </h2>
                <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
                  The Pro Report asks 50 questions across 6 engines, with ChatGPT, Gemini and Perplexity asked 3 times each: enough answers to measure where you really stand, not a {asked}-answer
                  snapshot.
                </p>
                <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Locked in this quick check">
                  {moreRivals > 0 && (
                    <li className="flex items-center gap-1.5">
                      <IconLock className="h-3.5 w-3.5 text-muted" />
                      {moreRivals} more competitors
                    </li>
                  )}
                  <li className="flex items-center gap-1.5">
                    <IconLock className="h-3.5 w-3.5 text-muted" />
                    {lockedPages} cited pages
                  </li>
                  {moreFixes > 0 && (
                    <li className="flex items-center gap-1.5">
                      <IconLock className="h-3.5 w-3.5 text-muted" />
                      {moreFixes} more {moreFixes === 1 ? "fix" : "fixes"} flagged
                    </li>
                  )}
                </ul>
              </div>
              <div className="md:w-72">
                <a href={proHref} className="btn-primary btn-lg w-full">
                  Get my Pro Report · {dollars(slots.pro.priceCents)}
                </a>
                <p className="mt-2 text-center text-xs leading-relaxed text-muted">
                  {slotLine(slots.pro) ? `${slotLine(slots.pro)} · ` : ""}One-time · {GUARANTEE.short}
                </p>
                <p className="mt-3 text-center text-xs leading-relaxed text-muted">Next: check your questions, pay securely with Stripe, report in about 10 minutes.</p>
              </div>
            </div>
            <div className="flex flex-col gap-x-6 border-t border-line bg-surface-muted px-6 py-1 text-sm sm:flex-row sm:flex-wrap sm:px-7">
              <a href={snapHref} className="inline-flex min-h-11 items-center gap-1.5 text-muted hover:text-foreground">
                Or start with the {dollars(slots.snapshot.priceCents)} Snapshot (it counts toward Pro later)
              </a>
              <a href={dfyHref} className="inline-flex min-h-11 items-center gap-1.5 text-muted hover:text-foreground">
                Rather we fix it for you? Done-for-you
              </a>
              <a href="/sample" className="inline-flex min-h-11 items-center gap-1.5 text-muted hover:text-foreground sm:ml-auto">
                See a sample Pro Report <IconArrow className="h-3.5 w-3.5" />
              </a>
            </div>
          </section>
        )}

        {owner && !v.whiteLabel && !r.email && <ResultEmailCapture id={v.id} token={t!} />}

        {/* 3. The evidence */}
        <div className="mt-12 grid gap-4 md:grid-cols-2 md:items-start">
          {quotes.length > 0 && (
            <section aria-labelledby="t-quotes-h" className="card p-5 sm:p-6">
              <h2 id="t-quotes-h" className="text-base font-semibold">
                What AI said
              </h2>
              <div className="mt-4 space-y-5">
                {quotes.map((q, i) => (
                  <figure key={i} className={i > 0 ? "border-t border-line pt-5" : ""}>
                    <blockquote className="border-l-2 border-line-strong pl-4 text-[15px] leading-relaxed text-ink-soft">&ldquo;{q.quote}&rdquo;</blockquote>
                    <figcaption className="mt-2 pl-4 text-xs leading-relaxed text-muted">
                      {engineLabel(q.engine)}, asked &ldquo;{q.prompt}&rdquo;{q.about ? "" : `, without mentioning ${brand}`}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}
          <section aria-labelledby="t-cited-h" className="card p-5 sm:p-6">
            <h2 id="t-cited-h" className="text-base font-semibold">
              Pages AI cites in your category
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              {missingFrom > 0
                ? `AI leaned on ${missingFrom} page${missingFrom === 1 ? "" : "s"} that mention your competitors but not you. Here's the first:`
                : `AI cited ${cited.length} page${cited.length === 1 ? "" : "s"} in your category. Here's the first:`}
            </p>
            {cited[0] && (
              <div className="mt-4 rounded-lg border border-line bg-surface-muted px-3.5 py-3 text-sm">
                <p className="font-medium">{cited[0].label}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {cited[0].domain} · {SOURCE_LABELS[cited[0].type as SourceType] ?? cited[0].type}
                </p>
              </div>
            )}
            {cited.length > 1 && (
              <div className="relative mt-2">
                <ul className="select-none space-y-2 px-3.5 py-2 text-sm blur-[5px]" aria-hidden>
                  {cited.slice(1, 4).map((o, i) => (
                    <li key={i} className="truncate">
                      {o.domain} — {SOURCE_LABELS[o.type as SourceType] ?? o.type}
                    </li>
                  ))}
                </ul>
                <div className="absolute inset-0 grid place-items-center">
                  <p className="badge-solid gap-1.5 px-3 py-1.5">
                    <IconLock className="h-3.5 w-3.5" />+{cited.length - 1} more in the full report
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>

        <section aria-labelledby="t-fixes-h" className="card mt-4 p-5 sm:p-6">
          <div>
            <h2 id="t-fixes-h" className="text-base font-semibold">
              Top fixes we&apos;d start with
            </h2>

          </div>
          <ol className="mt-4 divide-y divide-line">
            {v.fixes.slice(0, 3).map((f, i) => (
              <li key={f.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                <span className="w-5 shrink-0 font-mono text-sm tabular-nums text-muted">{i + 1}</span>
                <span className="min-w-0">
                  <span className="font-medium">{f.title}</span>
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    <span className="badge">{f.impact} impact</span>
                    <span className="badge">{f.effort} effort</span>
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* 4. Keep it */}
        <section aria-labelledby="t-keep-h" className={`no-print card-muted mt-4 grid gap-6 p-5 sm:p-6 md:gap-10 ${planHref ? "md:grid-cols-2" : ""}`}>
          {planHref && (
            <div>
              <h2 id="t-keep-h" className="text-base font-semibold">
                Turn these into a plan
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">A checklist with due dates you can tick off, add to your calendar, or import into Notion, Trello or Asana.</p>
              <a href={planHref} className="btn-ghost btn-sm mt-4">
                Open action plan
              </a>
            </div>
          )}
          <div>
            <h2 id={planHref ? undefined : "t-keep-h"} className="text-base font-semibold">
              Share this result
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {owner ? "Send it to your co-founder or team, or post it. Shared links show the results only, never your email." : "Send it to your team, or post it."}
            </p>
            <ShareBar
              className="mt-4"
              url={shareUrl}
              title={`${brand}: AI visibility check`}
              text={
                rivals[0]
                  ? `ChatGPT & Perplexity mentioned ${brand} in ${mentioned} of ${asked} answers. ${rivals[0].name} came up in ${Math.round(rivals[0].mentionRate * asked)}.${v.whiteLabel ? "" : " Checked free with WhyThem (whythem.dev)."}`
                  : `How ChatGPT & Perplexity see ${brand}${v.whiteLabel ? "" : " (free check by WhyThem, whythem.dev)"}:`
              }
            />
          </div>
        </section>

        {v.whiteLabel ? (
          <div className="card mt-10 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <p className="font-medium">Want the full picture and a fix plan? Talk to {v.whiteLabel.agencyName ?? "us"}.</p>
            {bookingUrl ? (
              <a href={bookingUrl} className="btn-primary">
                Book a call
              </a>
            ) : v.whiteLabel.contactEmail ? (
              <a href={`mailto:${v.whiteLabel.contactEmail}`} className="btn-primary">
                Get in touch
              </a>
            ) : null}
          </div>
        ) : (
          <section aria-labelledby="t-compare-h" className="mt-16 border-t border-line pt-12">
            <h2 id="t-compare-h" className="text-2xl font-semibold tracking-tight">
              Compare the full reports
            </h2>
            <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">Every engine, every question, every cited page, and the exact fixes. Delivered in about 10 minutes.</p>
            <div className="mt-8">
              <PricingCards domain={v.domain} teaser={owner ? { id: v.id, token: t! } : undefined} />
            </div>
          </section>
        )}
        {v.whiteLabel && <p className="mt-10 text-xs text-muted">{INDEPENDENCE}</p>}
      </div>
    </div>
  );
}

export default function TeaserPage(props: PageProps<"/t/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <TeaserPageInner {...props} />
    </Suspense>
  );
}
