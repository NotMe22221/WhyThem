import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { PageLoading } from "@/components/PageLoading";
import { getReport, tokenOk } from "@/lib/reports";
import { friendReferralsOn } from "@/lib/env";
import { checkExtraRerun, newestComplete, orderState, rerunCheckoutHref } from "@/lib/rerun";
import { CAP_WINDOW_DAYS, REWARD_CAP, customerFor, ensureFriendCode, inviteUrl, rewardsFor, type RewardView } from "@/lib/friend-referral";
import { IconArrowLeft, IconCheck } from "@/components/app/icons";
import { InviteShare } from "./InviteShare";

export const metadata: Metadata = { title: "Give 20%, get a free re-run", robots: { index: false, follow: false } };

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const PAID = ["paid", "partially_refunded", "dev_unpaid"];

function Shell({ children, back }: { children: React.ReactNode; back?: string }) {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-24 pt-8 sm:pt-12">
      {back && (
        <a href={back} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-foreground">
          <IconArrowLeft className="h-4 w-4" /> Back to your report
        </a>
      )}
      {children}
    </div>
  );
}

function RewardRow({ w, useHref }: { w: RewardView; useHref: string }) {
  const label =
    w.state === "pending"
      ? `Pending until ${day(w.grantAfter)}`
      : w.state === "ready"
        ? "Ready: 1 free re-run"
        : w.state === "used"
          ? "Used"
          : w.state === "void"
            ? "Void (refunded)"
            : `Over the limit of ${REWARD_CAP} a month`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
      <span className="min-w-0">
        <span className={w.state === "ready" ? "font-medium text-emerald-800" : w.state === "void" || w.state === "capped" ? "text-muted" : ""}>{label}</span>
        <span className="block text-xs text-muted">Friend&apos;s purchase on {day(w.createdAt)}</span>
      </span>
      {w.state === "ready" && (
        <a href={useHref} className="btn-primary shrink-0">
          Use it
        </a>
      )}
    </li>
  );
}

/** The owner's friend-referral page: their invite link, the terms, and their rewards. Owner token on a paid report. */
async function ReferInner(props: PageProps<"/refer">) {
  await io();
  const sp = await props.searchParams;
  const id = typeof sp.r === "string" ? sp.r : "";
  const t = typeof sp.t === "string" ? sp.t : "";
  const r = id && t ? await getReport(id).catch(() => null) : null;
  const owner = !!r && tokenOk(r.accessToken, t);
  const back = owner ? `/r/${r!.id}?t=${encodeURIComponent(t)}` : undefined;

  const on = friendReferralsOn();
  const st = owner ? await orderState(r!.orderId) : null;
  const valid = owner && !!r && !r.agencyId && !r.whiteLabel && !!r.email && !!st?.orderStatus && PAID.includes(st.orderStatus) && (r.kind === "snapshot" || r.kind === "pro");
  if (!on && !valid) {
    return (
      <Shell back={back}>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Referrals are paused</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted">We&apos;ve paused friend referrals for now. Rewards you&apos;ve already unlocked stay usable.</p>
      </Shell>
    );
  }
  if (!valid || !r?.email) {
    return (
      <Shell back={back}>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Give 20%, get a free re-run</h1>
        <p role="status" className="mt-3 text-[15px] leading-relaxed text-muted">
          This link isn&apos;t valid. Open your referral page from a paid Snapshot or Pro Report (the link is in the re-run box on your report).
        </p>
        <a href="/reports" className="btn-primary mt-6">
          Find your reports
        </a>
      </Shell>
    );
  }

  const customer = await customerFor(r.email);
  const url = on ? inviteUrl(await ensureFriendCode(customer.id)) : null;
  const { chain } = await checkExtraRerun(r);
  const newest = newestComplete(chain) ?? r;
  const useHref = rerunCheckoutHref(newest, true);
  const rewards = await rewardsFor(customer.id);

  return (
    <Shell back={back}>
      <p className="kicker mt-4">Referrals</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{url ? "Give 20%, get a free re-run" : "Referrals are paused"}</h1>
      <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
        {url ? (
          <>
            Your friend gets 20% off their first Snapshot or Pro Report. Once they&apos;ve kept it past the 7-day refund window, you get a free re-run of your latest report (up to{" "}
            {REWARD_CAP} a month).
          </>
        ) : (
          "We've paused friend referrals for now: invite links don't give a discount and new purchases don't earn rewards. Rewards you've already unlocked stay usable below."
        )}
      </p>

      {url && (
        <section aria-label="Your invite link" className="card mt-6 p-5 sm:p-6">
          <InviteShare url={url} />
        </section>
      )}

      <section aria-labelledby="rw-h" className="card mt-6 p-5 sm:p-6">
        <h2 id="rw-h" className="text-base font-semibold">
          Your rewards
        </h2>
        {rewards.length ? (
          <ul className="mt-2 divide-y divide-line">
            {rewards.map((w) => (
              <RewardRow key={w.id} w={w} useHref={useHref} />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">None yet. When a friend buys with your link, it shows here with the date your free re-run unlocks.</p>
        )}
      </section>

      <section aria-labelledby="terms-h" className="mt-8">
        <h2 id="terms-h" className="text-base font-semibold">
          How it works
        </h2>
        <ul className="mt-3 space-y-2 text-sm text-muted">
          {[
            "Your friend opens your link and gets 20% off their first Snapshot or Pro Report (not done-for-you, upgrades, re-runs or agency packs). It's valid for 30 days after they open it.",
            "Your free re-run unlocks 8 days after their purchase, once the 7-day refund window has passed. If they're refunded, the reward is void.",
            `Up to ${REWARD_CAP} free re-runs in any ${CAP_WINDOW_DAYS} days. A free re-run is compared with your newest report, like a paid one.`,
            "No self-referrals: your own email, a colleague at your company, or a site you already checked don't count. The friend discount can't be combined with promo codes.",
          ].map((x) => (
            <li key={x} className="flex gap-2.5">
              <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <span>{x}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted">
          Full rules in our{" "}
          <a href="/legal/terms#referrals" className="underline underline-offset-2 hover:text-foreground">
            terms
          </a>
          . Rewards are re-runs, never cash.
        </p>
      </section>
    </Shell>
  );
}

export default function ReferPage(props: PageProps<"/refer">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ReferInner {...props} />
    </Suspense>
  );
}
