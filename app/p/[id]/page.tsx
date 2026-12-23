import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { getReport, tokenOk } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { buildPlan } from "@/lib/plan";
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
  const tasks = buildPlan(v);
  const q = `?t=${encodeURIComponent(t!)}`;
  const planUrl = `${appUrl}/p/${id}${q}`;
  const wl = v.whiteLabel;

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
        {tasks.length} tasks from your {v.kind === "teaser" ? "free check" : "report"}, with due dates. Tick them off as you go: progress is saved for everyone with this link.
      </p>

      <div className="no-print mt-5 flex flex-wrap gap-2">
        <a href="#share" className="btn-ghost btn-sm">
          <IconShare className="h-4 w-4 text-muted" /> Share with your team
        </a>
        <a href="#share" className="btn-ghost btn-sm">
          <IconCalendar className="h-4 w-4 text-muted" /> Add to calendar, Notion, Trello or Asana
        </a>
      </div>
      <div className="mt-8">
        <PlanChecklist id={id} token={t!} initial={v.planState} tasks={tasks.map((x) => ({ ...x, due: x.due.toISOString() }))} />
      </div>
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

export default function PlanPage(props: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <PlanInner {...props} />
    </Suspense>
  );
}
