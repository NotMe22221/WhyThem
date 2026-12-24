"use client";
import { useState } from "react";
import { IconCalendar } from "@/components/app/icons";

type S =
  | { state: "available"; until: string }
  | { state: "early"; availableFrom: string }
  | { state: "used"; href: string }
  | { state: "expired" };

/** What comes after the included re-run (lib/rerun extraRerunOffer), serialised for the client. */
export type RerunOfferProp =
  | { state: "newer"; href: string; date: string }
  /** This Snapshot was upgraded to a Pro Report: its next run belongs there (the Pro includes a re-run). */
  | { state: "upgraded"; href: string; date: string }
  | { state: "offer"; variant: "another" | "addon" | "again"; href: string; date: string; price: string; upgrade?: { href: string; label: string } };

const fmt = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric" });

export function RerunPanel({
  id,
  token,
  status,
  offer,
  referHref,
}: {
  id: string;
  token: string;
  status?: S | null;
  offer?: RerunOfferProp | null;
  /** Friend referral page (/refer), hidden for white-label reports and when referrals are paused. */
  referHref?: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const newer = offer?.state === "newer" ? offer : null;
  const paid = offer?.state === "offer" ? offer : null;
  const upgraded = offer?.state === "upgraded" ? offer : null;
  // A newer run replaces "you've used your re-run": it's where the comparison (and the next re-run) lives. After an
  // upgrade, a still-open Snapshot re-run (bought as an add-on) stays usable; otherwise the Pro Report takes over.
  const st = newer ? null : status?.state === "expired" && (paid || upgraded) ? null : (status ?? null);
  const upgradedMain = upgraded && !st ? upgraded : null;

  const title = newer
    ? `There's a newer run: see your ${fmt(newer.date)} re-run`
    : upgradedMain
      ? "You upgraded to a Pro Report"
    : paid && !st
      ? paid.variant === "another"
        ? `Run another re-run · ${paid.price}: compared with your ${fmt(paid.date)} report`
        : paid.variant === "addon"
          ? `Add a re-run · ${paid.price}`
          : `Check again · ${paid.price}`
      : "Your included re-run";
  const body = newer
    ? "Each re-run is compared with the run before it. The newest one has the latest answers and what changed."
    : upgradedMain
      ? "Your Pro Report asks more questions and includes a free re-run, compared with it. Start your next run from there."
    : paid && !st
      ? paid.variant === "addon"
        ? `The same questions and competitors, asked again on every engine, then compared with your ${fmt(paid.date)} report: clear changes vs normal variation.`
        : paid.variant === "again"
          ? `Ask the same questions again and compare with this ${fmt(paid.date)} run: clear changes vs normal variation.`
          : "The same questions and competitors, asked again on every engine. Clear changes are marked apart from normal variation."
      : st?.state === "available"
        ? `Ask the same questions again and see what changed since this report. Available until ${fmt(st.until)}.`
        : st?.state === "early"
          ? `Available from ${fmt(st.availableFrom)}, so your fixes have time to take effect. We'll compare it with this report and email you when it opens.`
          : st?.state === "used"
            ? "You've used your re-run. See the before/after comparison."
            : st?.state === "expired"
              ? "The re-run window for this report has ended."
              : "";

  return (
    <div id="rerun" className="no-print card flex scroll-mt-24 flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 text-sm">
        <p className="font-medium">{title}</p>
        {body && <p className="mt-1 text-muted">{body}</p>}
        {paid && !st && referHref && (
          <p className="mt-2 text-muted">
            <a href={referHref} className="font-medium text-foreground underline underline-offset-2">
              Or get one free: give a friend 20% off
            </a>
          </p>
        )}
        {upgraded && st && (
          <p className="mt-2 text-muted">
            You also upgraded to a Pro Report, which includes its own re-run.{" "}
            <a href={upgraded.href} className="font-medium text-foreground underline underline-offset-2">
              Open your Pro Report
            </a>
          </p>
        )}
        {error && (
          <p role="alert" className="mt-2 text-red-700">
            {error}
          </p>
        )}
      </div>
      {newer && (
        <a href={newer.href} className="btn-primary shrink-0">
          See the newest run
        </a>
      )}
      {upgradedMain && (
        <a href={upgradedMain.href} className="btn-primary shrink-0">
          Open your Pro Report
        </a>
      )}
      {paid && !st && (
        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          <a href={paid.href} className="btn-primary">
            {paid.variant === "again" ? "Check again" : paid.variant === "addon" ? "Add a re-run" : "Run another re-run"}
          </a>
          {paid.upgrade && (
            <a href={paid.upgrade.href} className="text-xs text-muted underline underline-offset-2 hover:text-foreground">
              {paid.upgrade.label}
            </a>
          )}
        </div>
      )}
      {st?.state === "available" && (
        <button
          className="btn-primary shrink-0"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            const res = await fetch(`/api/rerun/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token }) }).catch(() => null);
            const data = await res?.json().catch(() => ({}));
            if (res?.ok && data?.url) window.location.href = data.url;
            else {
              setError(data?.error ?? "Couldn't start the re-run. Please try again.");
              setBusy(false);
            }
          }}
        >
          {busy ? "Starting…" : "Run my re-run"}
        </button>
      )}
      {st?.state === "early" && (
        // The plan's calendar file has a "Run your re-run" event inside the window, next to the fixes it should follow.
        <a href={`/p/${id}/calendar.ics?t=${encodeURIComponent(token)}`} className="btn-ghost shrink-0">
          <IconCalendar className="h-4 w-4 text-muted" /> Add to calendar
        </a>
      )}
      {st?.state === "used" && (
        <a href={st.href} className="btn-ghost shrink-0">
          See what changed
        </a>
      )}
    </div>
  );
}
