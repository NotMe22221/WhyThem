"use client";
import { useId, useRef, useState } from "react";

/** Free trial: 1 white-label Snapshot plus 5 quick checks for prospects, no card. */
export function AgencyTrialForm() {
  const id = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [site, setSite] = useState("");
  const [company, setCompany] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const errId = `${id}-error`;
  if (state === "done")
    return (
      <div className="card p-6" role="status">
        <p className="font-semibold">Check your inbox</p>
        <p className="mt-1 text-[15px] text-muted">
          We sent a link to confirm your email (it works for 24 hours). Confirm it to open your agency dashboard, add your logo and booking link, then run
          your free white-label Snapshot and 5 quick checks on prospects you&apos;re pitching. If your agency already has an account, the email tells you how to
          sign in instead.
        </p>
      </div>
    );
  return (
    <form
      className="card p-5 sm:p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setState("busy");
        setError(null);
        const res = await fetch("/api/agency/trial", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, agencyDomain: site, company }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? "Something went wrong.");
          setState("idle");
          emailRef.current?.focus();
          return;
        }
        setState("done");
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
        <div>
          <label htmlFor={`${id}-email`} className="field-label">
            Agency email
          </label>
          <input
            ref={emailRef}
            id={`${id}-email`}
            className="input"
            type="email"
            placeholder="you@youragency.com"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : undefined}
          />
        </div>
        <div>
          <label htmlFor={`${id}-site`} className="field-label">
            Agency website
          </label>
          <input
            id={`${id}-site`}
            className="input"
            placeholder="youragency.com"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            value={site}
            onChange={(e) => setSite(e.target.value)}
            required
          />
        </div>
        <input className="hidden" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} aria-hidden />
        <button className="btn-accent w-full sm:col-span-2 lg:col-span-1 lg:w-auto" disabled={state === "busy"}>
          {state === "busy" ? "Sending…" : "Start free trial"}
        </button>
      </div>
      <p className="field-help mt-3">No card. Use your agency email; we&apos;ll email you a confirm link.</p>
      {error && (
        <p id={errId} role="alert" className="field-error">
          {error}
        </p>
      )}
    </form>
  );
}
