"use client";
import { Countdown, LocalTime, useClock } from "@/components/Countdown";
import { dollars } from "@/lib/ladder";

export type HoldInfo = {
  expiresAt: string;
  /** What the hold means at today's prices (the lower of the held and the live price). */
  cents: { snapshot: number; pro: number };
  /** The deadline in UTC, shown until the browser can show local time. */
  untilUtc: string;
};

/**
 * "Your price is held: Pro Report $49 · Snapshot $9 until Sun Dec 27, 3:41pm (your time)", with the time left. The
 * deadline is the hold's stored expiry (lib/price-hold), so it never resets on reload; once it passes, this disappears.
 */
export function HoldNotice({ hold, className = "", note = true }: { hold: HoldInfo; className?: string; note?: boolean }) {
  const now = useClock();
  if (now != null && now >= Date.parse(hold.expiresAt)) return null;
  return (
    <div role="status" className={`rounded-lg border border-accent/25 bg-accent-soft px-4 py-3 text-sm leading-relaxed text-accent-ink ${className}`}>
      <p>
        <span className="font-semibold">Your price is held:</span>{" "}
        <span className="tabular-nums">
          Pro Report {dollars(hold.cents.pro)} · Snapshot {dollars(hold.cents.snapshot)}
        </span>{" "}
        until <LocalTime iso={hold.expiresAt} fallback={hold.untilUtc} />
        <Countdown until={hold.expiresAt} className="ml-1 font-medium" prefix="· " suffix=" left" />
      </p>
      {note && <p className="mt-1 text-[13px] text-accent-ink/85">Held for 48 hours from your free check, even if the early-buyer price goes up meanwhile. Checkout from here charges it automatically.</p>}
    </div>
  );
}
