import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import type { Metadata } from "next";
import { getReport, tokenOk } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { pct } from "@/lib/view";
import { ProgressView } from "@/components/ProgressView";
import { ShareBar } from "@/components/ShareBar";
import { currentProCents, currentlyLaunch, dollars, LAUNCH } from "@/lib/pricing";
import { appUrl } from "@/lib/env";
import { PricingCards } from "@/components/PricingCards";
import { Bar, ScoreDial, engineLabel } from "@/components/report/parts";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import { ResultEmailCapture } from "@/components/ResultEmailCapture";
import { GUARANTEE } from "@/lib/guarantee";

export const metadata: Metadata = { robots: { index: false, follow: false } };

async function TeaserPageInner(props: PageProps<"/t/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  await io();
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, t)) notFound();

  if (r.status !== "complete" || !r.metrics) {
    return <ProgressView estimate="Usually takes about a minute." emailed={!!r.email} id={r.id} token={t!} initial={r.progress ?? null} title={`Asking AI about ${r.domain}…`} />;
  }

  const v = toView(r);
  const m = v.metrics;
  const brand = m.site.brandName;
  const rivals = m.brands.filter((b) => !b.isTarget).slice(0, 3);
  const me = m.brands.find((b) => b.isTarget);
  const quote = m.quotes.aboutYou[0] ?? null;
  const instead = m.quotes.insteadOfYou[0] ?? null;
  const asked = m.overall.answersTotal;
  const mentioned = Math.round(m.overall.mentionRate * asked);
  const nq = m.overall.promptsTotal;
  const lockedPages = m.outreach.length || m.sources.topUrls.length;
  const proHref = `/checkout?${new URLSearchParams({ tier: "pro", domain: v.domain, teaser: v.id, tt: t! })}`;
  const snapHref = `/checkout?${new URLSearchParams({ tier: "snapshot", domain: v.domain, teaser: v.id, tt: t! })}`;
  // Proof: show one real cited page you're missing from; the rest stay locked.
  const cited = m.outreach.length ? m.outreach.map((o) => ({ label: o.title || o.domain, domain: o.domain, type: o.type })) : m.sources.topUrls.map((u) => ({ label: u.title || u.domain, domain: u.domain, type: u.type }));
  const missingFrom = m.outreach.length;
  const hook =
    mentioned === 0
      ? `We asked AI ${nq} questions your buyers ask. ${brand} wasn't mentioned once.`
      : `${brand} came up in ${mentioned} of ${asked} AI answers${rivals[0] ? `. ${rivals[0].name} came up in ${Math.round(rivals[0].mentionRate * asked)}` : ""}.`;

  return (
    <div>
      {v.whiteLabel && <style>{".site-chrome{display:none}"}</style>}
      {v.demo && (
        <div className="bg-amber-100 px-5 py-2 text-center text-sm text-amber-900">Demo data: engine answers are synthetic because API keys aren&apos;t configured.</div>
      )}
      <div className="mx-auto max-w-5xl px-5 py-14">
        <p className="eyebrow">Free AI visibility check · {v.domain}</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">{hook}</h1>
        <p className="mt-3 text-sm text-muted">
          Quick check: {m.overall.promptsTotal} questions on {Object.keys(m.engines).map(engineLabel).join(" and ")}. The full report asks 30–50 questions across 5+ engines.
        </p>

        <div className="mt-10 grid gap-6 lg:grid-cols-[260px_1fr]">
          <div className="card flex flex-col items-center justify-center p-6">
            <ScoreDial score={v.score} grade={m.grade} />
            <p className="mt-3 text-center text-xs text-muted">AI Visibility Score (quick check)</p>
          </div>
          <div className="card p-6">
            <p className="eyebrow">How often AI mentions each brand</p>
            <ul className="mt-4 space-y-3">
              {[...rivals, ...(me ? [me] : [])]
                  .sort((a, b) => b.mentionRate - a.mentionRate)
                  .map((b) => (
                    <li key={b.key} className="flex items-center gap-3 text-sm">
                      <span className={`w-36 leading-tight ${b.isTarget ? "font-semibold" : "truncate font-medium"}`}>{b.isTarget ? `${brand} (you)` : b.name}</span>
                      <Bar value={b.mentionRate} highlight={b.isTarget} />
                      <span className="w-20 text-right text-muted">{pct(b.mentionRate)}</span>
                    </li>
                  ))}
            </ul>
          </div>
        </div>

        {!v.whiteLabel && !r.email && <ResultEmailCapture id={v.id} token={t!} />}

        {!v.whiteLabel && (
          <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-foreground bg-white p-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold">
                {!rivals[0]
                  ? "See the full picture across every AI engine."
                  : me && me.mentionRate >= rivals[0].mentionRate
                    ? `You're ahead in this quick check. See if that holds on every engine, and how to stay ahead of ${rivals[0].name}.`
                    : `See exactly why AI picks ${rivals[0].name}, and how to take that spot.`}
              </p>
              <p className="mt-1 text-sm text-muted">
                Locked in this quick check: {Math.max(0, m.brands.length - 1 - rivals.length) > 0 ? `${m.brands.length - 1 - rivals.length} more competitors, ` : ""}
                {lockedPages} cited pages, {Math.max(0, v.fixes.length - 3)} more fixes. The Pro Report asks 50 questions across 6 engines, with ChatGPT, Gemini and Perplexity asked 3 times each.
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
              <a href={proHref} className="btn-primary">
                Get my Pro Report · {dollars(currentProCents())}
              </a>
              <span className="text-xs text-muted">
                {currentlyLaunch() ? `Launch price until ${LAUNCH.label} · ` : ""}One-time · {GUARANTEE.short}
              </span>
              <a href={snapHref} className="text-xs font-medium underline underline-offset-4">
                Or start with the $49 Snapshot (it counts toward Pro later)
              </a>
              <a href="/pricing#done-for-you" className="text-xs text-muted underline underline-offset-4">
                Rather we fix it for you? Done-for-you
              </a>
            </div>
          </div>
        )}

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          {(quote || instead) && (
            <figure className="card p-6">
              <figcaption className="text-xs text-muted">
                {quote
                  ? `${engineLabel(quote.engine)} on “${quote.prompt}”`
                  : `${engineLabel(instead!.engine)} on “${instead!.prompt}” — without mentioning ${brand}`}
              </figcaption>
              <blockquote className="mt-3 text-sm leading-relaxed">&ldquo;{(quote ?? instead)!.quote}&rdquo;</blockquote>
            </figure>
          )}
          <div className="card relative overflow-hidden p-6">
            <p className="eyebrow">Pages AI cites in your category</p>
            <p className="mt-2 text-sm">
              {missingFrom > 0
                ? `AI leaned on ${missingFrom} page${missingFrom === 1 ? "" : "s"} that mention your competitors but not you. Here's the first:`
                : `AI cited ${cited.length} page${cited.length === 1 ? "" : "s"} in your category. Here's the first:`}
            </p>
            {cited[0] && (
              <p className="mt-3 rounded-lg bg-stone-50 px-3 py-2 text-sm">
                <span className="font-medium">{cited[0].label}</span>
                <span className="block text-xs text-muted">
                  {cited[0].domain} · {SOURCE_LABELS[cited[0].type as SourceType] ?? cited[0].type}
                </span>
              </p>
            )}
            <div className="relative mt-2">
              <ul className="select-none space-y-2 text-sm blur-[5px]" aria-hidden>
                {cited.slice(1, 4).map((o, i) => (
                  <li key={i} className="truncate">
                    {o.domain} — {SOURCE_LABELS[o.type as SourceType] ?? o.type}
                  </li>
                ))}
              </ul>
              {cited.length > 1 && (
                <div className="absolute inset-0 grid place-items-center">
                  <p className="rounded-full bg-foreground px-4 py-2 text-xs font-medium text-white">+{cited.length - 1} more in the full report</p>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="card mt-6 p-6">
          <p className="eyebrow">Top fixes we&apos;d start with</p>
          <ol className="mt-4 space-y-2 text-sm">
            {v.fixes.slice(0, 3).map((f, i) => (
              <li key={f.id} className="flex gap-3">
                <span className="font-mono text-muted">{i + 1}.</span>
                <span>
                  <span className="font-medium">{f.title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{f.impact} impact · {f.effort} effort</span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="no-print mt-6 grid gap-4 md:grid-cols-2">
          <div className="card p-5">
            <p className="font-medium">Turn these into a plan</p>
            <p className="mt-1 text-sm text-muted">A checklist with due dates you can tick off, add to your calendar, or import into Notion, Trello or Asana.</p>
            <a href={`/p/${v.id}?t=${encodeURIComponent(t!)}`} className="btn-ghost mt-4 inline-flex">
              Open action plan
            </a>
          </div>
          <div className="card p-5">
            <p className="font-medium">Share this result</p>
            <p className="mt-1 text-sm text-muted">Send it to your co-founder or team, or post it.</p>
            <ShareBar
              className="mt-4"
              url={`${appUrl}/t/${v.id}?t=${encodeURIComponent(t!)}`}
              title={`${brand}: AI visibility check`}
              text={
                rivals[0]
                  ? `ChatGPT & Perplexity mentioned ${brand} in ${mentioned} of ${asked} answers. ${rivals[0].name} came up in ${Math.round(rivals[0].mentionRate * asked)}.${v.whiteLabel ? "" : " Checked free with WhyThem (whythem.dev)."}`
                  : `How ChatGPT & Perplexity see ${brand}${v.whiteLabel ? "" : " (free check by WhyThem, whythem.dev)"}:`
              }
            />
          </div>
        </div>

        {v.whiteLabel ? (
          <div className="card mt-10 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <p className="font-medium">Want the full picture and a fix plan? Talk to {v.whiteLabel.agencyName ?? "us"}.</p>
            {v.whiteLabel.bookingUrl ? (
              <a href={v.whiteLabel.bookingUrl} className="btn-primary">Book a call</a>
            ) : v.whiteLabel.contactEmail ? (
              <a href={`mailto:${v.whiteLabel.contactEmail}`} className="btn-primary">Get in touch</a>
            ) : null}
          </div>
        ) : (
          <div className="mt-14">
            <h2 className="text-2xl font-semibold tracking-tight">See the whole picture</h2>
            <p className="mt-2 text-sm text-muted">Every engine, every question, every cited page, and the exact fixes. Delivered in about 10 minutes.</p>
            <div className="mt-6">
              <PricingCards domain={v.domain} teaser={{ id: v.id, token: t! }} />
            </div>
          </div>
        )}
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
