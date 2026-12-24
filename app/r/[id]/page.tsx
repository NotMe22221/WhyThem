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
import { RerunPanel } from "@/components/report/RerunPanel";
import { rerunStatus } from "@/lib/rerun";
import { upgradableSnapshot, upgradeCreditCents } from "@/lib/upgrade";
import { dollars } from "@/lib/ladder";
import { liveSlots } from "@/lib/slots";
import { SUPPORT_EMAIL } from "@/lib/site";
import { privateTitle } from "@/components/report/meta";

export async function generateMetadata(props: PageProps<"/r/[id]">): Promise<Metadata> {
  return privateTitle(props, "AI visibility report");
}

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
        {sp.paid === "1" && r.status === "awaiting_payment" && (
          // Stripe hasn't confirmed the payment yet: a card takes seconds, a bank debit can take a few days.
          <div role="status" className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm text-amber-900">
            Thanks! We&apos;re waiting for Stripe to confirm your payment. Card payments take a few seconds; bank payments can take a few days. Your report starts as soon as it&apos;s confirmed, and we&apos;ll email the link to {r.email ?? "you"}.
          </div>
        )}
        {sp.paid === "1" && r.status !== "awaiting_payment" && (
          <div role="status" className="border-b border-emerald-200 bg-emerald-50 px-5 py-3 text-center text-sm text-emerald-900">
            Payment received, thank you. Your report is being built now, and we&apos;ll also email the link to {r.email ?? "you"}.
          </div>
        )}
        <ProgressView
          estimate="Usually takes about 10 minutes. We ask every question several times on each engine."
          id={r.id}
          token={t!}
          initial={r.progress ?? null}
          initialStatus={r.status}
          kind="paid"
          domain={r.domain}
          supportEmail={r.whiteLabel ? null : SUPPORT_EMAIL}
          title={r.source === "rerun" ? `Re-running your AI visibility report for ${r.domain}` : `Building the AI visibility report for ${r.domain}`}
        />
      </div>
    );
  }

  const view = toView(r);
  const canUpgrade = view.kind === "snapshot" && !view.whiteLabel && !!(await upgradableSnapshot(r.id, t));
  const upgradeSlots = canUpgrade ? await liveSlots() : null;
  const upgrade = upgradeSlots ? { pro: upgradeSlots.pro.priceCents, credit: await upgradeCreditCents(r, upgradeSlots.pro.priceCents) } : null;
  const upgradeHref =
    view.kind === "pro" || view.whiteLabel
      ? undefined
      : canUpgrade
        ? `/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, upgrade: r.id, ut: t! })}`
        : `/checkout?tier=pro&domain=${encodeURIComponent(r.domain)}`;
  const q = `?t=${encodeURIComponent(t!)}`;
  // Re-run: compare with the original report.
  const parent = r.source === "rerun" && r.parentReportId ? await getReport(r.parentReportId) : null;
  const previous = parent?.status === "complete" && parent.metrics ? toView(parent) : undefined;
  const rr = await rerunStatus(r);
  const rerun =
    rr.state === "none" ? null : (
      <RerunPanel
        id={r.id}
        token={t!}
        status={
          rr.state === "available"
            ? { state: "available", until: rr.until.toISOString() }
            : rr.state === "early"
              ? { state: "early", availableFrom: rr.availableFrom.toISOString() }
              : rr.state === "used"
                ? { state: "used", href: `/r/${rr.childId}?t=${encodeURIComponent(rr.childToken)}#changes` }
                : { state: "expired" }
        }
      />
    );
  return (
    <FullReport
      r={view}
      upgradeHref={upgradeHref}
      planHref={`/p/${r.id}${q}`}
      shareUrl={`${appUrl}/r/${r.id}${q}`}
      previous={previous}
      rerun={rerun}
      answersHref={`/r/${r.id}/answers${q}`}
      pdfHref={`/api/report/${r.id}/pdf${q}`}
      upgradeLabel={canUpgrade && upgrade ? `Upgrade to Pro for ${dollars(upgrade.pro - upgrade.credit)} (your ${dollars(upgrade.credit)} counts)` : undefined}
    />
  );
}

export default function ReportPage(props: PageProps<"/r/[id]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ReportPageInner {...props} />
    </Suspense>
  );
}
