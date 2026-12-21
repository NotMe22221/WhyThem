"use client";
import { useState } from "react";

type S =
  | { state: "available"; until: string }
  | { state: "early"; availableFrom: string }
  | { state: "used"; href: string }
  | { state: "expired" };

const fmt = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric" });

export function RerunPanel({ id, token, status }: { id: string; token: string; status: S }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="no-print card flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm">
        <p className="font-medium">Your included re-run</p>
        <p className="mt-1 text-muted">
          {status.state === "available" && `Ask the same questions again and see what changed since this report. Available until ${fmt(status.until)}.`}
          {status.state === "early" && `Available from ${fmt(status.availableFrom)}, so your fixes have time to take effect. We'll compare it with this report.`}
          {status.state === "used" && "You've used your re-run. See the before/after comparison."}
          {status.state === "expired" && "The re-run window for this report has ended."}
        </p>
        {error && (
          <p role="alert" className="mt-2 text-red-700">
            {error}
          </p>
        )}
      </div>
      {status.state === "available" && (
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
      {status.state === "used" && (
        <a href={status.href} className="btn-ghost shrink-0">
          See what changed
        </a>
      )}
    </div>
  );
}
