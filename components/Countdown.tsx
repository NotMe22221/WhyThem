"use client";
import { useSyncExternalStore } from "react";
import { leftText, shortWhen } from "@/lib/countdown";

/*
 * Countdowns to real server-side deadlines only (a stored price hold's expiry, a promotion code's Stripe expiry):
 * the deadline comes from the server and never moves on reload. Nothing renders on the server (the time left would
 * be wrong in a cached page); the browser fills it in, minute by minute, with no animation.
 */

const TICK = 15_000;
const subscribe = (cb: () => void) => {
  const id = setInterval(cb, 5_000);
  return () => clearInterval(id);
};
/** Rounded to the tick, so React sees the same value until it really changes. */
const snapshot = () => Math.floor(Date.now() / TICK) * TICK;
const serverSnapshot = () => null;

/** The browser's clock (null while rendering on the server or hydrating). */
export function useClock(): number | null {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** "47h 12m left", or nothing once the deadline has passed. */
export function Countdown({ until, className = "", prefix = "", suffix = " left" }: { until: string; className?: string; prefix?: string; suffix?: string }) {
  const now = useClock();
  const text = now == null ? null : leftText(Date.parse(until) - now);
  if (!text) return null;
  return (
    <span role="timer" className={`tabular-nums ${className}`}>
      {prefix}
      {text}
      {suffix}
    </span>
  );
}

/** A deadline in the reader's own time zone ("Sun Dec 27, 3:41pm (your time)"); `fallback` until the browser runs. */
export function LocalTime({ iso, fallback }: { iso: string; fallback: string }) {
  const now = useClock();
  return <time dateTime={iso}>{now == null ? fallback : `${shortWhen(iso)} (your time)`}</time>;
}
