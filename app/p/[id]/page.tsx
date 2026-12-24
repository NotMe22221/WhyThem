import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { getReport, tokenOk } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { fullReportLabel, gateReportPlan } from "@/lib/plan-free";
import { getSlots } from "@/lib/slots";
import { dollars, slotLine } from "@/lib/ladder";
import { GUARANTEE } from "@/lib/guarantee";
import { appUrl } from "@/lib/env";
import { PageLoading } from "@/components/PageLoading";
import { PlanChecklist } from "@/components/PlanChecklist";
import { ShareBar } from "@/components/ShareBar";
import { privateTitle } from "@/components/report/meta";
import { IconArrowLeft, IconCalendar, IconDownload, IconShare } from "@/components/app/icons";

export async function generateMetadata(props: PageProps<"/p/[id]">): Promise<Metadata> {
  return privateTitle(props, "AI visibility action plan");
}

async function PlanInner(props: PageProps<"/p/[id]">) {
  await io();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, t) || r.status !== "complete" || !r.metrics) notFound();
  const v = toView(r);
  const brand = v.metrics.site.brandName;
  const isFree = v.kind === "teaser";
  const all = gateReportPlan(v);
  const tasks = all.filter((x) => !x.locked);
  const lockedCount = all.length - tasks.length;
  const q = `?t=${encodeURIComponent(t!)}`;
  const planUrl = `${appUrl}/p/${id}${q}`;
  const wl = v.whiteLabel;
  // One name for the paid report across the page: white-label prospects never see WhyThem's tier names.
  const label = fullReportLabel(wl);
  const upsell = isFree && lockedCount > 0 ? <Upsell wl={wl} domain={v.domain} id={id} token={t!} locked={lockedCount} /> : null;

  const backHref = `/${v.kind === "teaser" ? "t" : "r"}/${id}${q}`;
  const backLabel = v.kind === "teaser" ? "results" : "full report";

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
          ? `The ${tasks.length} fixes from your free check, with due dates and how to do them. ${lockedCount} more ${lockedCount === 1 ? "fix was" : "fixes were"} flagged and ${lockedCount === 1 ? "is" : "are"} listed below. ${label[0].toUpperCase() + label.slice(1)} runs a fuller check and explains every fix it finds.`
          : `${tasks.length} tasks from your ${isFree ? "free check" : "report"}, with due dates.`}{" "}
        Tick them off as you go: progress is saved for everyone with this link.
      </p>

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
          token={t!}
          initial={v.planState}
          tasks={all.map((x) => ({ ...x, due: x.due.toISOString() }))}
          lockedNote={`In ${label}`}
        />
      </div>
      {upsell && <div className="no-print mt-10">{upsell}</div>}
      <section id="share" aria-label="Share and export" className="no-print card-muted mt-12 scroll-mt-24 space-y-8 p-5 sm:p-6">
        <div>
          <h2 className="text-base font-semibold">Share with your team</h2>
          <ShareBar
            className="mt-3"
            url={planUrl}
            title={`${brand} AI visibility plan`}
            text={`Our plan to get ${brand} recommended by ChatGPT, Gemini and Perplexity (${tasks.length} tasks):`}
          />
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
            Calendar file works with Google Calendar, Outlook and Apple Calendar. In Notion use Import, then CSV; in Trello, Asana and most task tools use their CSV import.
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
