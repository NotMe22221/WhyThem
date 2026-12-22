"use client";
import { useEffect, useState } from "react";
import { LAUNCH, PRO_LIST_CENTS, dollars, launchActive } from "@/lib/pricing";

/** Pro price for static pages: decided in the browser so it switches back to $149 exactly at the deadline. */
export function ProPrice({ mode = "card" }: { mode?: "card" | "inline" }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  const launch = now === null ? true : launchActive(now);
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
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  if (now !== null && !launchActive(now)) return null;
  return (
    <p className={className}>
      Launch price until {LAUNCH.label}, then {dollars(PRO_LIST_CENTS)}.
    </p>
  );
}
