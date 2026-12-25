"use client";
import { useSyncExternalStore } from "react";
import { Countdown, useClock } from "@/components/Countdown";
import { shortWhen } from "@/lib/countdown";
import type { LaunchDeal } from "@/lib/promos";

/*
 * The Product Hunt launch deal (code HUNTED). Nothing about it is built into this file: the server passes the deal in
 * (lib/promos.ts getLaunchDeal) only while Stripe really accepts the code (switched on at its start, not expired, uses
 * left), so the code isn't in any page before launch and the site stops offering it once the uses run out. In the
 * browser it also shows only inside its real window, from its start until the Stripe promotion code's expires_at.
 * Visitors from Product Hunt (?ref=producthunt or utm_source=producthunt, remembered 7 days by RefCapture) also see it
 * on /pricing and checkout.
 */

/** "Fri Jan 1, 12am PT": the real expiry, in Pacific time (Product Hunt's clock). Pure. */
export const dealUntil = (d: Pick<LaunchDeal, "expiresAt">) => `${shortWhen(d.expiresAt, "America/Los_Angeles").replace(":00", "")} PT`;
/** "Product Hunt launch deal: 25% off with code HUNTED until Fri Jan 1, 12am PT". Pure. */
export const dealLine = (d: LaunchDeal) => `Product Hunt launch deal: ${d.percentOff}% off with code ${d.code} until ${dealUntil(d)}`;
/** "12 uses left", only when the server sent a real (low) number. Pure. */
export const dealLeft = (d: LaunchDeal) => (d.left != null && d.left > 0 ? `${d.left} ${d.left === 1 ? "use" : "uses"} left` : null);
export const PH_COOKIE = "wt_ph";

const inWindow = (d: LaunchDeal, now: number) => now >= Date.parse(d.startsAt) && now < Date.parse(d.expiresAt);

/** Did this visitor arrive from Product Hunt (now, or within the last 7 days)? */
function fromProductHunt() {
  const q = new URLSearchParams(window.location.search);
  if (q.get("ref")?.toLowerCase() === "producthunt" || q.get("utm_source")?.toLowerCase() === "producthunt") return true;
  return document.cookie.split("; ").some((c) => c === `${PH_COOKIE}=1`);
}
const noop = () => () => {};

/** Inside the launch bar (shown by CSS only while <html data-deal> is set by the head script, see lib/site.ts). */
export function DealInBar({ deal }: { deal: LaunchDeal | null }) {
  if (!deal) return null;
  const left = dealLeft(deal);
  return (
    <span className="ph-deal">
      {" "}
      <span className="font-medium text-foreground">{dealLine(deal)}</span>
      <Countdown until={deal.expiresAt} className="text-muted" prefix=" (" suffix={` left${left ? `, ${left}` : ""})`} />.
    </span>
  );
}

/** For Product Hunt visitors on /pricing and checkout, inside the real window only. */
export function DealBanner({ deal, className = "" }: { deal: LaunchDeal | null; className?: string }) {
  const now = useClock();
  const fromPh = useSyncExternalStore(noop, fromProductHunt, () => false);
  if (!deal || now == null || !fromPh || !inWindow(deal, now)) return null;
  const left = dealLeft(deal);
  return (
    <div role="note" className={`rounded-lg border border-line bg-surface-muted px-4 py-3 text-sm leading-relaxed ${className}`}>
      <p>
        <span className="font-semibold">{dealLine(deal)}</span>
        <Countdown until={deal.expiresAt} className="text-muted" prefix=" · " />
        {left && <span className="text-muted"> · {left}</span>}
      </p>
      <p className="mt-1 text-[13px] text-muted">
        Type {deal.code} on the Stripe payment page (&ldquo;Add promotion code&rdquo;). Works on any order while uses last, and can&apos;t be combined with a friend discount.
      </p>
    </div>
  );
}
