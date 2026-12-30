import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import { notFound, redirect } from "next/navigation";
import { io } from "next/cache";
import type { Metadata } from "next";
import { ensureShareToken, getReport, reportAccess } from "@/lib/reports";
import { toView } from "@/lib/view-load";
import { answerStats, dfyOffer } from "@/lib/report-stats";
import { appUrl } from "@/lib/env";
import { FullReport } from "@/components/report/FullReport";
import { ProgressView } from "@/components/ProgressView";
import { RerunPanel } from "@/components/report/RerunPanel";
import { extraRerunOffer, rerunStatus } from "@/lib/rerun";
import { TIERS } from "@/lib/pipeline/presets";
import { friendReferralsOn } from "@/lib/env";
import { upgradableSnapshot, upgradeCreditCents } from "@/lib/upgrade";
import { dollars } from "@/lib/ladder";
import { liveSlots } from "@/lib/slots";
import { SUPPORT_EMAIL } from "@/lib/site";
import { privateTitle } from "@/components/report/meta";
import { hasFixPrompts } from "@/lib/fix-prompt";
import { reconcileForReport } from "@/lib/reconcile";

export async function generateMetadata(props: PageProps<"/r/[id]">): Promise<Metadata> {
  return privateTitle(props, "AI visibility report");
}

async function ReportPageInner(props: PageProps<"/r/[id]">) {
  const { id } = await props.params;
  const sp = await props.searchParams;
  const t = typeof sp.t === "string" ? sp.t : null;
  const s = typeof sp.s === "string" ? sp.s : null;
  await io();
  const r = await getReport(id);
  const access = r ? reportAccess(r, t, s) : null;
  if (!r || !access || r.status === "draft") notFound();
  // Shared links (?s=) are read-only: no upgrade credit, re-run, action plan edits or the buyer's email.
  const owner = access === "owner";

  if (owner && sp.paid === "1" && r.status === "awaiting_payment" && (await reconcileForReport(r.id))) {
    // Stripe confirmed the payment directly (its webhook hadn't arrived yet): reload so the page shows the build.
    redirect(`/r/${r.id}?t=${encodeURIComponent(t!)}&paid=1`);
  }
  if (r.status !== "complete" || !r.metrics) {
    return (
      <div>
        {owner && sp.paid === "1" && r.status === "awaiting_payment" && (
          // Stripe hasn't confirmed the payment yet: a card takes seconds, a bank debit can take a few days.
          <div role="status" className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm text-amber-900">
            Thanks! We&apos;re waiting for Stripe to confirm your payment. Card payments take a few seconds; bank payments can take a few days. Your report starts as soon as it&apos;s confirmed, and we&apos;ll email the link to {r.email ?? "you"}.
          </div>
        )}
        {owner && sp.paid === "1" && r.status !== "awaiting_payment" && (
          <div role="status" className="border-b border-emerald-200 bg-emerald-50 px-5 py-3 text-center text-sm text-emerald-900">
            Payment received, thank you. Your report is being built now, and we&apos;ll also email the link to {r.email ?? "you"}.
          </div>
        )}
        <ProgressView
          estimate="Usually takes about 10 minutes. We ask every question several times on each engine."
          id={r.id}
          token={owner ? t! : s!}
          initial={r.progress ?? null}
          initialStatus={r.status}
          kind="paid"
          domain={r.domain}
          supportEmail={r.whiteLabel ? null : SUPPORT_EMAIL}
          whiteLabel={!!r.whiteLabel}
          title={r.source === "rerun" ? `Re-running your AI visibility report for ${r.domain}` : `Building the AI visibility report for ${r.domain}`}
        />
      </div>
    );
  }

  const view = toView(r);
  const canUpgrade = owner && view.kind === "snapshot" && !view.whiteLabel && !!(await upgradableSnapshot(r.id, t));
  const upgradeSlots = canUpgrade ? await liveSlots() : null;
  const upgrade = upgradeSlots ? { pro: upgradeSlots.pro.priceCents, credit: await upgradeCreditCents(r, upgradeSlots.pro.priceCents) } : null;
  const upgradeHref =
    view.kind === "pro" || view.whiteLabel
      ? undefined
      : canUpgrade
        ? `/checkout?${new URLSearchParams({ tier: "pro", domain: r.domain, upgrade: r.id, ut: t! })}`
        : `/checkout?tier=pro&domain=${encodeURIComponent(r.domain)}`;
  const q = `?t=${encodeURIComponent(t!)}`;
  // Every number links to the raw answers, for the owner (?t=) and for shared viewers (?s=) alike.
  const viewQ = owner ? q : `?s=${encodeURIComponent(s!)}`;
  const isRerun = r.source === "rerun";
  const stats = await answerStats({ id: r.id, completedAt: r.completedAt, metrics: view.metrics });
  // Pro to Done-for-you upgrade (contract: WS4's checkout prices it). Offered only when the checkout would accept it:
  // never to a Done-for-you buyer, after the upgrade, or on an unpaid Pro report.
  const dfy = owner ? await dfyOffer(r) : null;
  const dfyHref = dfy === "offer" ? `/checkout?${new URLSearchParams({ tier: "dfy", dfyFor: r.id, dt: t! })}` : undefined;
  // Re-run: compare with the run before it. Upgrade (Snapshot -> Pro): compare with the Snapshot (contract 4).
  const parent = (r.source === "rerun" || r.source === "upgrade") && r.parentReportId ? await getReport(r.parentReportId) : null;
  const previous = parent?.status === "complete" && parent.metrics ? toView(parent) : undefined;
  const rr = owner ? await rerunStatus(r) : ({ state: "none" } as const);
  // What comes next: a $39 re-run (after the included one, for a Snapshot without it, or again after a re-run), or a
  // pointer to the newer run when this one isn't the newest. Never for white-label (agency) reports or shared links.
  const next = owner && !r.whiteLabel && !r.agencyId ? await extraRerunOffer(r) : null;
  const price = dollars(TIERS.rerun.priceCents);
  const referHref = owner && !r.whiteLabel && !r.agencyId && friendReferralsOn() ? `/refer?r=${r.id}&t=${encodeURIComponent(t!)}` : null;
  const rerun =
    rr.state === "none" && !next ? null : (
      <RerunPanel
        id={r.id}
        token={t!}
        status={
          rr.state === "none"
            ? null
            : rr.state === "available"
              ? { state: "available", until: rr.until.toISOString() }
              : rr.state === "early"
                ? { state: "early", availableFrom: rr.availableFrom.toISOString() }
                : rr.state === "used"
                  ? { state: "used", href: `/r/${rr.childId}?t=${encodeURIComponent(rr.childToken)}#changes` }
                  : { state: "expired" }
        }
        offer={
          !next
            ? null
            : next.state !== "offer"
              ? next
              : {
                  ...next,
                  price,
                  ...(next.variant === "addon" && canUpgrade && upgrade && upgradeHref
                    ? { upgrade: { href: upgradeHref, label: `Or upgrade to Pro for ${dollars(upgrade.pro - upgrade.credit)}${upgrade.credit > 0 ? ` (your ${dollars(upgrade.credit)} counts)` : ""}: 50 questions, a re-run included` } }
                    : {}),
                }
        }
        referHref={referHref}
      />
    );
  return (
    <FullReport
      r={view}
      upgradeHref={upgradeHref}
      planHref={owner ? `/p/${r.id}${q}` : undefined}
      shareUrl={`${appUrl}/r/${r.id}?s=${encodeURIComponent(await ensureShareToken(r))}`}
      previous={previous}
      rerun={rerun}
      answersHref={`/r/${r.id}/answers${viewQ}`}
      pdfHref={`/api/report/${r.id}/pdf${viewQ}`}
      fixesMdHref={hasFixPrompts(view.kind) ? `/api/report/${r.id}/fixes${viewQ}` : undefined}
      isOwner={owner}
      isRerun={isRerun}
      stats={stats}
      dfyHref={dfyHref}
      dfyTaken={dfy === "taken"}
      hasRerun={rr.state === "early" || rr.state === "available"}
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
