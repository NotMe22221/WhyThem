"use client";
import { useState } from "react";

/** Free trial: one white-label report on a prospect, no card. */
export function AgencyTrialForm() {
  const [email, setEmail] = useState("");
  const [site, setSite] = useState("");
  const [company, setCompany] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<{ msg: string; signin?: boolean } | null>(null);
  if (state === "done")
    return (
      <div className="card mt-12 p-6" role="status">
        <p className="font-medium">Check your inbox</p>
        <p className="mt-1 text-sm text-muted">We sent you a sign-in link. Your free white-label report is waiting in your agency dashboard: run it on a prospect you&apos;re pitching.</p>
      </div>
    );
  return (
    <form
      className="card mt-12 flex flex-col gap-4 p-6 md:flex-row md:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("busy");
        setError(null);
        const res = await fetch("/api/agency/trial", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, agencyDomain: site, company }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError({ msg: data.error ?? "Something went wrong.", signin: data.signin });
          setState("idle");
          return;
        }
        setState("done");
      }}
    >
      <div className="md:max-w-xs">
        <p className="font-medium">Try one free</p>
        <p className="mt-1 text-sm text-muted">One white-label report on a prospect you&apos;re pitching. No card. Use your agency email.</p>
      </div>
      <input className="input md:flex-1" type="email" placeholder="you@youragency.com" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Agency email" />
      <input className="input md:flex-1" placeholder="youragency.com" value={site} onChange={(e) => setSite(e.target.value)} required aria-label="Agency website" />
      <input className="hidden" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} aria-hidden />
      <button className="btn-primary whitespace-nowrap" disabled={state === "busy"}>
        {state === "busy" ? "Setting up…" : "Get my free report"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-700 md:basis-full">
          {error.msg} {error.signin && <a className="underline" href="/agency/signin">Sign in</a>}
        </p>
      )}
    </form>
  );
}
