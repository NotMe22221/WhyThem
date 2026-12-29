"use client";
import { useRef, useState } from "react";
import { IconCheck } from "@/components/app/icons";

/**
 * Asks for an email for a free check, with an unticked opt-in for follow-ups. "result": under the finished result.
 * "progress": while the check is still running, so someone who closes the tab (or an in-app browser) still gets it.
 * A real form: without JavaScript it posts natively and the API redirects back to /t with ?emailed=1 or
 * ?email_error=<code>, which the page passes in as `sent` / `initialError`.
 */
export function ResultEmailCapture({
  id,
  token,
  variant = "result",
  onDone,
  sent = false,
  initialError = null,
}: {
  id: string;
  token: string;
  variant?: "result" | "progress";
  onDone?: () => void;
  sent?: boolean;
  initialError?: string | null;
}) {
  const progress = variant === "progress";
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">(sent ? "done" : "idle");
  const [error, setError] = useState<string | null>(initialError);
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "busy") return;
    setState("busy");
    setError(null);
    const res = await fetch(`/api/teaser/${id}/email`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token, email, consent }) }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setError(data?.error ?? "Something went wrong. Please try again.");
      setState("idle");
      inputRef.current?.focus();
      return;
    }
    setState("done");
    onDone?.();
  }

  if (state === "done")
    return (
      <div className="card-muted mt-4 flex items-start gap-2.5 p-5 text-sm" role="status">
        <IconCheck className="mt-0.5 h-4 w-4 text-accent" />
        <p className="font-medium">
          {progress ? "Got it. We'll email you the link as soon as your result is ready (usually within a minute)." : "Sent. Check your inbox for your results and the 3 fixes to start with."}
        </p>
      </div>
    );
  return (
    <form method="post" action={`/api/teaser/${id}/email`} onSubmit={submit} className="card-muted mt-4 p-5 sm:p-6" aria-labelledby="rec-h">
      <input type="hidden" name="t" value={token} />
      <h2 id="rec-h" className="text-base font-semibold">
        {progress ? "Closing this tab? Get the result by email" : "Email me this result and the 3 fixes to start with"}
      </h2>
      <p className="mt-1 text-sm text-muted">{progress ? "1 email with your result link, plus optional tips." : "So you can share it with your team or come back to it later."}</p>
      <label htmlFor="rec-email" className="field-label mt-4">
        Your email
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          ref={inputRef}
          id="rec-email"
          name="email"
          className="input sm:max-w-sm"
          type="email"
          required
          placeholder="you@yourcompany.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          aria-invalid={!!error || undefined}
          aria-describedby={error ? "rec-error" : undefined}
        />
        <button className="btn-ghost whitespace-nowrap aria-disabled:cursor-wait aria-disabled:opacity-70" aria-disabled={state === "busy" || undefined}>
          {state === "busy" ? "Sending…" : progress ? "Email me the result" : "Email it to me"}
        </button>
      </div>
      {error && (
        <p id="rec-error" role="alert" className="field-error">
          {error}
        </p>
      )}
      <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-muted">
        <input type="checkbox" name="consent" className="mt-0.5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Also email me tips on my results, plus price changes and occasional WhyThem news (a few emails at most). Unsubscribe in one click.</span>
      </label>
    </form>
  );
}
