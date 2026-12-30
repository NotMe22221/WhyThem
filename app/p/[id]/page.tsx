import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { fullReportLabel } from "@/lib/plan-free";
import { openTaskCount } from "@/lib/plan";
import { loadPlan } from "./load";
import { getSlots } from "@/lib/slots";
import { dollars, slotLine } from "@/lib/ladder";
import { GUARANTEE } from "@/lib/guarantee";
import { PageLoading } from "@/components/PageLoading";
import { CopyLink, PlanChecklist } from "@/components/PlanChecklist";
import { privateTitle } from "@/components/report/meta";
import { fixPrompts } from "@/lib/fix-prompt";
import { answerStats } from "@/lib/report-stats";
import { headlineNumbers } from "@/lib/report-numbers";
import { IconArrowLeft, IconCalendar, IconDownload, IconMail, IconShare } from "@/components/app/icons";

const longDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

export async function generateMetadata(props: PageProps<"/p/[id]">): Promise<Metadata> {
  return privateTitle(props, "AI visibility action plan");
}

async function PlanInner(props: PageProps<"/p/[id]">) {
  await io();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  const s = typeof sp.s === "string" ? sp.s : null;
  // Team links (?s=) can read the plan and tick tasks. They never see the owner's token, the re-run button, upgrades
  // or the buyer's email.
  const p = await loadPlan(id, t, s);
  if (!p) notFound();
  const { r, v, owner, token, tokenParam, teamUrl, state, tasks: all } = p;
  const q = `?${tokenParam}=${encodeURIComponent(token)}`;
  const brand = v.metrics.site.brandName;
  const isFree = v.kind === "teaser";
  const wl = v.whiteLabel;
  const tasks = all.filter((x) => !x.locked);
  const lockedCount = all.length - tasks.length;
  const openCount = openTaskCount(tasks, state);
  // One name for the paid report across the page: white-label prospects never see WhyThem's tier names.
  const label = fullReportLabel(wl);
  // Paid reports: each fix task carries the same AI-agent prompt as the report's fix plan (none on a free check).
  const prompts = isFree ? {} : fixPrompts(v, headlineNumbers(v.metrics, await answerStats({ id: r.id, completedAt: r.completedAt, metrics: v.metrics })));
  const upsell = owner && isFree && lockedCount > 0 ? <Upsell wl={wl} domain={v.domain} id={id} token={t!} locked={lockedCount} /> : null;
  // Pro owners with work left can hand it over (WS4 prices the upgrade; the Pro payment counts toward it). Not from a
  // re-run's plan: it shares the original's order, so the Pro payment could be credited twice.
  const dfyHref = owner && v.kind === "pro" && !wl && !r.agencyId && r.source !== "rerun" && openCount >= 2 ? `/checkout?${new URLSearchParams({ tier: "dfy", dfyFor: id, dt: t! })}` : null;

  // "This week" extras, owner and non-white-label only (team links and agency clients never see them): the included
  // re-run while it's open (once it's used or closed, the report's re-run panel shows the paid options), and a quiet
  // referral link. Both use the owner's token, so they never render on a ?s= page.
  const ownerExtras = owner && !wl && !r.agencyId && !isFree;
  const rerunHref = ownerExtras && p.rerun.state === "available" ? `/r/${id}?t=${encodeURIComponent(t!)}#rerun` : null;
  const referHref = ownerExtras && process.env.FRIEND_REFERRALS !== "off" ? `/refer?${new URLSearchParams({ r: id, t: t! })}` : null;
  const weekExtras =
    rerunHref || referHref ? (
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        {rerunHref && p.rerun.state === "available" && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a href={rerunHref} className="btn-secondary btn-sm">
              Run your re-run
            </a>
            <span className="text-sm text-muted">Open until {longDay(p.rerun.until)}. Best once you&apos;ve shipped a fix.</span>
          </div>
        )}
        {referHref && (
          <a href={referHref} className="inline-flex min-h-11 items-center text-sm text-muted underline decoration-line-strong underline-offset-4 hover:text-foreground">
            Give a friend 20% off, get a free re-run
          </a>
        )}
      </div>
    ) : null;

  const backHref = `/${isFree ? "t" : "r"}/${id}${q}`;
  const backLabel = isFree ? "results" : owner ? "full report" : "report";
  const mailto = `mailto:?${new URLSearchParams({
    subject: `${brand} AI visibility plan`,
    body: `Here's our plan to get ${brand} recommended by AI assistants (${tasks.length} tasks, with due dates). Tick tasks off as you go; progress is shared with everyone on this link:\n\n${teamUrl}`,
  })
    .toString()
    .replace(/\+/g, "%20")}`;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-20 pt-8 sm:pt-12">
      {wl && <style>{".site-chrome{display:none}"}</style>}
      <a href={backHref} className="no-print inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <IconArrowLeft className="h-4 w-4" /> Back to the {backLabel}
      </a>
      {wl?.agencyName && <p className="mt-4 text-sm text-muted">Prepared by {wl.agencyName}</p>}
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{brand}: AI visibility plan</h1>
      <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
        {isFree && lockedCount > 0
          ? `The ${tasks.length} fixes from ${owner ? "your" : "the"} free check, with due dates and how to do them. ${lockedCount} more ${lockedCount === 1 ? "fix was" : "fixes were"} flagged and ${lockedCount === 1 ? "is" : "are"} listed below. ${label[0].toUpperCase() + label.slice(1)} runs a fuller check and explains every fix it finds.`
          : `${tasks.length} tasks from ${owner ? "your" : "the"} ${isFree ? "free check" : "report"}, with due dates.`}{" "}
        {owner ? "Tick them off as you go: progress is saved for you and everyone you share the team link with." : "Tick them off as you go: progress is shared with everyone on this team link."}
      </p>
      {p.carried && (
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">Fixes you ticked off before the re-run are already marked done.</p>
      )}

      <div className="no-print mt-5 flex flex-wrap gap-2">
        <a href="#share" className="btn-ghost btn-sm">
          <IconShare className="h-4 w-4 text-muted" /> Share with your team
        </a>
        <a href="#share" className="btn-ghost btn-sm">
          <IconCalendar className="h-4 w-4 text-muted" /> Add to calendar, Notion, Trello or Asana
        </a>
      </div>
      {upsell && <div className="no-print mt-6">{upsell}</div>}
      <div className="mt-8">
        <PlanChecklist
          id={id}
          token={token}
          tokenParam={tokenParam}
          initial={state}
          now={new Date().toISOString()}
          tasks={all.map((x) => ({ ...x, due: x.due.toISOString(), prompt: !x.locked && x.id.startsWith("fix:") ? prompts[x.id.slice(4)] : undefined }))}
          lockedNote={`In ${label}`}
          weekExtras={weekExtras}
        />
      </div>
      {dfyHref && (
        <p className="no-print mt-6 text-sm text-muted">
          {openCount} tasks still open?{" "}
          <a href={dfyHref} className="font-medium text-foreground underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
            Have us do the open tasks
          </a>{" "}
          (done for you within 7 days; your Pro payment counts toward it).
        </p>
      )}
      {upsell && <div className="no-print mt-10">{upsell}</div>}
      <section id="share" aria-label="Share and export" className="no-print card-muted mt-12 scroll-mt-24 space-y-8 p-5 sm:p-6">
        <div>
          <h2 className="text-base font-semibold">Share with your team</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            The team link opens this plan and lets anyone tick tasks off.{owner ? " It doesn't give access to your re-run, upgrades or your email address." : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <CopyLink url={teamUrl} />
            <a className="btn-ghost btn-sm" href={mailto}>
              <IconMail className="h-4 w-4 text-muted" /> Email to a teammate
            </a>
          </div>
        </div>
        <div>
          <h2 className="text-base font-semibold">Put it in your tools</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <a className="btn-ghost btn-sm" href={`/p/${id}/calendar.ics${q}`}>
              <IconCalendar className="h-4 w-4 text-muted" /> Add to calendar (.ics)
            </a>
            <a className="btn-ghost btn-sm" href={`/p/${id}/tasks.csv${q}`}>
              <IconDownload className="h-4 w-4 text-muted" /> Download CSV (Notion, Trello, Asana)
            </a>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Calendar file works with Google Calendar, Outlook and Apple Calendar. In Notion use Import, then CSV; in Trello, Asana and most task tools use their CSV import. Both link back to the team link.
          </p>
        </div>
        <a href={backHref} className="btn-link text-sm">
          <IconArrowLeft className="h-4 w-4" /> Back to the {backLabel}
        </a>
      </section>
    </div>
  );
}

/** Honest upsell on free-check plans: what the paid report adds, at the live slot price. */
async function Upsell({ wl, domain, id, token, locked }: { wl: { agencyName?: string; bookingUrl?: string; contactEmail?: string } | null; domain: string; id: string; token: string; locked: number }) {
  // Don't promise these exact fixes: the paid report is a new, larger run and builds its fixes from that data.
  const more = locked === 1 ? "1 more fix" : `${locked} more fixes`;
  if (wl) {
    const href = wl.bookingUrl ?? (wl.contactEmail ? `mailto:${wl.contactEmail}` : null);
    return (
      <section className="card flex flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center sm:p-6">
        <p className="text-[15px] leading-relaxed">
          <span className="font-medium">Your free check flagged {more}.</span> A full report runs a fuller check and explains every fix it finds. Ask {wl.agencyName ?? "us"} about it.
        </p>
        {href && (
          <a href={href} className="btn-primary shrink-0">
            {wl.bookingUrl ? "Book a call" : "Get in touch"}
          </a>
        )}
      </section>
    );
  }
  const slots = await getSlots();
  const pro = slots.pro;
  const line = slotLine(pro);
  const href = `/checkout?${new URLSearchParams({ tier: "pro", domain, teaser: id, tt: token })}`;
  return (
    <section className="card flex flex-col gap-5 p-5 sm:p-6 md:flex-row md:items-center md:justify-between">
      <div className="max-w-md">
        <h2 className="text-base font-semibold">Get every fix explained</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">
          Your free check flagged {more}. The Pro Report re-checks with 50 of your buyers&apos; questions and explains every fix its full check finds. It names the
          exact pages AI cites so you know where to get listed, and drafts the pitches, facts page and comparison page for you. You get the whole plan, dated like
          this one, plus a 4-week content plan.
        </p>
      </div>
      <div className="md:w-64">
        <a href={href} className="btn-primary w-full">
          Get my Pro Report · {dollars(pro.priceCents)}
        </a>
        <p className="mt-2 text-center text-xs leading-relaxed text-muted">
          {line ? `${line} · ` : ""}One-time · {GUARANTEE.short}
        </p>
      </div>
    </section>
  );
}

export default function PlanPage(props: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PlanInner {...props} />
    </Suspense>
  );
}
