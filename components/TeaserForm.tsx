"use client";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightIcon } from "@/components/ui/icons";

export function TeaserForm({ source = "organic", compact = false }: { source?: string; compact?: boolean }) {
  const router = useRouter();
  const id = useId();
  const domainRef = useRef<HTMLInputElement>(null);
  const [domain, setDomain] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/teaser", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ domain, email, company, source, consent }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error ?? "Something went wrong.");
      setBusy(false);
      domainRef.current?.focus();
      return;
    }
    router.push(`/t/${data.id}?t=${data.token}`);
  }

  const errId = `${id}-error`;
  const helpId = `${id}-help`;
  return (
    <form onSubmit={submit} className="@container space-y-3">
      <div className={compact ? "flex flex-col gap-3" : "flex flex-col gap-3 @lg:flex-row @lg:items-end"}>
        <div className="@lg:flex-[1.25]">
          <label htmlFor={`${id}-domain`} className="field-label">
            Your website
          </label>
          <input
            ref={domainRef}
            id={`${id}-domain`}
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
          <input id={`${id}-email`} className="input" type="email" placeholder="you@work.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </div>
        <input className="hidden" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} aria-hidden />
        <button className="btn-accent w-full @lg:w-auto" disabled={busy}>
          {busy ? "Starting…" : "Check my AI visibility"}
          {busy ? null : <ArrowRightIcon />}
        </button>
      </div>
      {email.trim() && (
        <label className="flex items-start gap-2.5 text-[13px] leading-snug text-muted">
          <input type="checkbox" className="mt-0.5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>Also send me two short follow-up emails with tips on my results and the current price. Unsubscribe in one click.</span>
        </label>
      )}
      {error && (
        <p id={errId} role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <p id={helpId} className="text-[13px] text-muted">
        Free, no sign-up. 5 buyer questions on 2 AI engines, results in about 60 seconds. Add your email for a copy.
      </p>
    </form>
  );
}
