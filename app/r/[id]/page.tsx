import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import type { Metadata } from "next";
import { getReport, tokenOk } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { appUrl } from "@/lib/env";
import { FullReport } from "@/components/report/FullReport";
import { ProgressView } from "@/components/ProgressView";

export const metadata: Metadata = { robots: { index: false, follow: false } };

async function ReportPageInner(props: PageProps<"/r/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  await io();
  const r = await getReport(id);
  if (!r || !tokenOk(r.accessToken, t) || r.status === "draft") notFound();

  if (r.status !== "complete" || !r.metrics) {
    return (
      <div>
        {sp.paid === "1" && (
          <div className="bg-emerald-50 px-5 py-3 text-center text-sm text-emerald-900">
            Payment received — thank you. Your report is being built now; we&apos;ll also email the link to {r.email ?? "you"}.
          </div>
        )}
        <ProgressView estimate="Usually takes about 10 minutes. We ask every question several times on each engine." id={r.id} token={t!} initial={r.progress ?? null} title={`Building the AI visibility report for ${r.domain}`} />
      </div>
    );
  }

  const view = toView(r);
  const upgradeHref = view.kind === "pro" || view.whiteLabel ? undefined : `/checkout?tier=pro&domain=${encodeURIComponent(r.domain)}`;
  const q = `?t=${encodeURIComponent(t!)}`;
  return <FullReport r={view} upgradeHref={upgradeHref} planHref={`/p/${r.id}${q}`} shareUrl={`${appUrl}/r/${r.id}${q}`} />;
}

export default function ReportPage(props: PageProps<"/r/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ReportPageInner {...props} />
    </Suspense>
  );
}
