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

export const metadata: Metadata = { title: "AI visibility action plan", robots: { index: false, follow: false } };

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

  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      {wl && <style>{".site-chrome{display:none}"}</style>}
      <p className="eyebrow">{wl?.agencyName ? `Prepared by ${wl.agencyName}` : "Action plan"}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">{brand}: AI visibility plan</h1>
      <p className="mt-2 text-sm text-muted">
        {tasks.length} tasks from your {v.kind === "teaser" ? "free check" : "report"}, with due dates. Tick them off as you go: progress is saved for everyone with this link.
      </p>

      <p className="no-print mt-3 text-sm">
        <a href="#share" className="underline underline-offset-4">Share with your team</a>
        <span className="mx-2 text-muted">·</span>
        <a href="#share" className="underline underline-offset-4">Add to calendar, Notion, Trello or Asana</a>
      </p>
      <div className="mt-6">
        <PlanChecklist id={id} token={t!} initial={v.planState} tasks={tasks.map((x) => ({ ...x, due: x.due.toISOString() }))} />
      </div>
      <div id="share" className="mt-12 space-y-4 border-t border-line pt-8">
        <div>
          <p className="text-sm font-medium">Share with your team</p>
          <ShareBar
            className="mt-2"
            url={planUrl}
            title={`${brand} AI visibility plan`}
            text={`Our plan to get ${brand} recommended by ChatGPT, Gemini and Perplexity (${tasks.length} tasks):`}
          />
        </div>
        <div>
          <p className="text-sm font-medium">Put it in your tools</p>
          <div className="no-print mt-2 flex flex-wrap gap-2 text-sm">
            <a className="rounded-lg border border-line bg-white px-3 py-1.5 hover:bg-stone-50" href={`/p/${id}/calendar.ics${q}`}>
              Add to calendar (.ics)
            </a>
            <a className="rounded-lg border border-line bg-white px-3 py-1.5 hover:bg-stone-50" href={`/p/${id}/tasks.csv${q}`}>
              Download CSV (Notion, Trello, Asana)
            </a>
            <a className="rounded-lg border border-line bg-white px-3 py-1.5 hover:bg-stone-50" href={`/${v.kind === "teaser" ? "t" : "r"}/${id}${q}`}>
              Back to the {v.kind === "teaser" ? "results" : "full report"}
            </a>
          </div>
          <p className="mt-2 text-xs text-muted">
            Calendar file works with Google Calendar, Outlook and Apple Calendar. In Notion use Import → CSV; in Trello, Asana and most task tools use their CSV import.
          </p>
        </div>
      </div>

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
