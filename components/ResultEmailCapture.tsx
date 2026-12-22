"use client";
import { useState } from "react";

/** Asks for an email after the results are shown (not before), with an unticked opt-in for follow-ups. */
export function ResultEmailCapture({ id, token }: { id: string; token: string }) {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    setError(null);
    const res = await fetch(`/api/teaser/${id}/email`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token, email, consent }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Something went wrong.");
      setState("idle");
      return;
    }
    setState("done");
  }

  if (state === "done")
    return (
      <div className="card mt-6 p-5 text-sm" role="status">
        <p className="font-medium">Sent. Check your inbox for your results and the 3 fixes to start with.</p>
      </div>
    );
  return (
    <form onSubmit={submit} className="card mt-6 p-5">
      <p className="font-medium">Email me this result and the 3 fixes to start with</p>
      <p className="mt-1 text-sm text-muted">So you can share it with your team or come back to it later.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input className="input sm:flex-1" type="email" required placeholder="you@yourcompany.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Your email" autoComplete="email" />
        <button className="btn-primary whitespace-nowrap" disabled={state === "busy"}>
          {state === "busy" ? "Sending…" : "Email it to me"}
        </button>
      </div>
      <label className="mt-3 flex items-start gap-2 text-xs text-muted">
        <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Also send me a few tips about my results and a reminder before the launch price ends. Unsubscribe in one click.</span>
      </label>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </form>
  );
}
