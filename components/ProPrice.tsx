"use client";
import { useSyncExternalStore } from "react";
import { LAUNCH, PRO_LIST_CENTS, dollars, launchActive } from "@/lib/pricing";

const noop = () => () => {};
/** Launch flag read in the browser (server render assumes the launch is on; it flips exactly at the deadline). */
function useLaunch() {
  return useSyncExternalStore(noop, () => launchActive(Date.now()), () => true);
}

/** Pro price for static pages. */
export function ProPrice({ mode = "card" }: { mode?: "card" | "inline" }) {
  const launch = useLaunch();
  if (mode === "inline") return <>{launch ? dollars(LAUNCH.proCents) : dollars(PRO_LIST_CENTS)}</>;
  return launch ? (
    <>
      {dollars(LAUNCH.proCents)}
      <span className="ml-2 text-xl font-normal text-muted line-through">{dollars(PRO_LIST_CENTS)}</span>
    </>
  ) : (
    <>{dollars(PRO_LIST_CENTS)}</>
  );
}

export function LaunchNote({ className = "" }: { className?: string }) {
  if (!useLaunch()) return null;
  return (
    <p className={className}>
      Launch price until {LAUNCH.label}, then {dollars(PRO_LIST_CENTS)}.
    </p>
  );
}

/** Homepage line: the launch offer, hidden automatically after the deadline. */
export function LaunchBanner({ className = "" }: { className?: string }) {
  if (!useLaunch()) return null;
  return (
    <p className={className}>
      <span className="mr-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white">Launch offer</span>
      The full Pro Report is {dollars(LAUNCH.proCents)} until {LAUNCH.label} (then {dollars(PRO_LIST_CENTS)}).
    </p>
  );
}
