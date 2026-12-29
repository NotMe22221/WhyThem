"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon } from "@/components/ui/icons";

/** Errors the visitor can act on: for caps, a next step instead of a dead end. */
type FormError = { message: string; code?: string };

const TIMEOUT_MS = 25_000;

/**
 * The free-check form. It is a real form (POST /api/teaser with named fields), so a visitor who submits before
 * React has loaded still gets their check: the server answers with a redirect to the result, or back here with the
 * error and their domain. Once hydrated, it submits with fetch, times out instead of hanging, and keeps the input.
 */
export function TeaserForm({ source = "organic", compact = false }: { source?: string; compact?: boolean }) {
  const router = useRouter();
  const id = useId();
  const domainRef = useRef<HTMLInputElement>(null);
  const [domain, setDomain] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormError | null>(null);

  // Back from a native form post with an error: show it on the form that sent it, with the visitor's domain.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const code = sp.get("check_error");
    if (!code || (sp.get("form") ?? "organic") !== source) return;
    const d = sp.get("domain") ?? "";
    for (const k of ["check_error", "domain", "form"]) sp.delete(k);
    const qs = sp.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after a no-JS post
    setDomain(d);
    setError({ code, message: MESSAGES[code] ?? "Something went wrong. Please try again." });
    domainRef.current?.focus();
  }, [source]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let fail: FormError;
    try {
      const res = await fetch("/api/teaser", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ domain, email, company, source, consent }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.id) {
        router.push(`/t/${data.id}?t=${encodeURIComponent(data.token)}`);
        return; // keep "Starting…" while the result page loads
      }
      fail = { code: data.code, message: data.error ?? (res.status >= 500 ? "Our server had a problem. Please try again in a minute." : "Something went wrong. Please try again.") };
    } catch (err) {
      fail = {
        code: "network",
        message:
          (err as Error)?.name === "AbortError"
            ? "This is taking longer than it should. Check your connection and try again."
            : "Couldn't reach our server. Check your connection and try again.",
      };
    } finally {
      clearTimeout(timer);
    }
    setError(fail);
    setBusy(false);
    domainRef.current?.focus();
  }

  const errId = `${id}-error`;
  const helpId = `${id}-help`;
  const limited = error?.code === "rate_limited" || error?.code === "rate_limited_email";
  const capped = limited || error?.code === "capacity";
  const proHref = `/checkout?${new URLSearchParams({ tier: "pro", ...(domain.trim() ? { domain: domain.trim() } : {}) })}`;
  return (
    <form method="post" action="/api/teaser" onSubmit={submit} className="@container space-y-3">
      <input type="hidden" name="source" value={source} />
      <div className={compact ? "flex flex-col gap-3" : "flex flex-col gap-3 @lg:flex-row @lg:items-end"}>
        <div className="@lg:flex-[1.25]">
          <label htmlFor={`${id}-domain`} className="field-label">
            Your website
          </label>
          <input
            ref={domainRef}
            id={`${id}-domain`}
            name="domain"
            className="input"
            placeholder="yourcompany.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            required
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${errId} ${helpId}` : helpId}
          />
        </div>
        <div className="@lg:flex-1">
          <label htmlFor={`${id}-email`} className="field-label">
            Email <span className="font-normal text-muted">(optional)</span>
          </label>
          <input id={`${id}-email`} name="email" className="input" type="email" placeholder="you@work.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        <input className="hidden" name="company" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} aria-hidden />
        <button type="submit" className="btn-accent w-full @lg:w-auto" disabled={busy}>
          {busy ? "Starting…" : "Check my AI visibility"}
          {busy ? null : <ArrowRightIcon />}
        </button>
      </div>
      {email.trim() && (
        <label className="flex items-start gap-2.5 text-[13px] leading-snug text-muted">
          <input type="checkbox" name="consent" className="mt-0.5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>Also email me tips on my results, plus price changes and occasional WhyThem news (a few emails at most). Unsubscribe in one click.</span>
        </label>
      )}
      {error && (
        <div id={errId} role="alert" className="text-sm text-red-700">
          <p>{error.message}</p>
          {capped && (
            <p className="mt-1.5 text-foreground">
              <a href={proHref} className="btn-link">
                Get the full report{domain.trim() ? ` for ${domain.trim()}` : ""}
              </a>{" "}
              <span className="text-muted">or</span>{" "}
              <a href="/sample" className="btn-link">
                see a sample report first
              </a>
              {limited ? <span className="text-muted">. More free checks open up within 24 hours.</span> : null}
            </p>
          )}
        </div>
      )}
      <p id={helpId} className="text-[13px] text-muted">
        Free, no sign-up. 5 buyer questions on 2 AI engines, results in about 60 seconds. Add your email for a copy.
      </p>
    </form>
  );
}

/** Messages for errors that come back through the URL after a no-JS form post (same wording as the API). */
const MESSAGES: Record<string, string> = {
  invalid: "Please enter a valid website (and a valid email, if you add one).",
  email: "Please use your work email.",
  domain: "That doesn't look like a valid website.",
  rejected: "Something went wrong. Please try again.",
  rate_limited: "You've used the 3 free checks this network gets in 24 hours.",
  rate_limited_email: "You've used the free checks for this email address in the last 24 hours.",
  capacity: "We're at capacity for free checks today. Please try again tomorrow, or get the full report now.",
};
