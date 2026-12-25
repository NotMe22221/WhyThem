"use client";
import { useSyncExternalStore } from "react";
import { Countdown, useClock } from "@/components/Countdown";
import { LAUNCH_DEAL, PROMOS, dealLive } from "@/lib/promos";
import { shortWhen } from "@/lib/countdown";

/*
 * The Product Hunt launch deal (code HUNTED, lib/promos.ts). Shown only inside its real window: from launch until the
 * Stripe promotion code's expires_at. Before launch day and after expiry nothing renders. Visitors from Product Hunt
 * (?ref=producthunt or utm_source=producthunt, remembered 7 days by RefCapture) also see it on /pricing and checkout.
 */

export const DEAL = PROMOS.find((p) => p.code === LAUNCH_DEAL)!;
/** "Fri Jan 1, 12am PT": the real expiry, in Pacific time (Product Hunt's clock). */
export const DEAL_UNTIL = `${shortWhen(DEAL.expiresAt!, "America/Los_Angeles").replace(":00", "")} PT`;
export const DEAL_LINE = `Product Hunt launch deal: ${DEAL.percentOff}% off with code ${DEAL.code} until ${DEAL_UNTIL}`;
export const PH_COOKIE = "wt_ph";

/** Did this visitor arrive from Product Hunt (now, or within the last 7 days)? */
function fromProductHunt() {
  const q = new URLSearchParams(window.location.search);
  if (q.get("ref")?.toLowerCase() === "producthunt" || q.get("utm_source")?.toLowerCase() === "producthunt") return true;
  return document.cookie.split("; ").some((c) => c === `${PH_COOKIE}=1`);
}
const noop = () => () => {};

/** Inside the launch bar (shown by CSS only while <html data-deal> is set by the head script, see lib/site.ts). */
export function DealInBar() {
  return (
    <span className="ph-deal">
      {" "}
      <span className="font-medium text-foreground">{DEAL_LINE}</span>
      <Countdown until={DEAL.expiresAt!} className="text-muted" prefix=" (" suffix=" left)" />.
    </span>
  );
}

/** For Product Hunt visitors on /pricing and checkout, inside the real window only. */
export function DealBanner({ className = "" }: { className?: string }) {
  const now = useClock();
  const fromPh = useSyncExternalStore(noop, fromProductHunt, () => false);
  if (now == null || !fromPh || !dealLive(DEAL, now)) return null;
  return (
    <div role="note" className={`rounded-lg border border-line bg-surface-muted px-4 py-3 text-sm leading-relaxed ${className}`}>
      <p>
        <span className="font-semibold">{DEAL_LINE}</span>
        <Countdown until={DEAL.expiresAt!} className="text-muted" prefix=" · " />
      </p>
      <p className="mt-1 text-[13px] text-muted">
        Type {DEAL.code} on the Stripe payment page (&ldquo;Add promotion code&rdquo;). Works on any order, up to {DEAL.maxRedemptions} uses in total, and can&apos;t be combined with a friend discount.
      </p>
    </div>
  );
}
