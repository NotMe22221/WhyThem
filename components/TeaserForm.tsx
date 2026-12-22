"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function TeaserForm({ source = "organic", compact = false }: { source?: string; compact?: boolean }) {
  const router = useRouter();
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
      return;
    }
    router.push(`/t/${data.id}?t=${data.token}`);
  }

  return (
    <form onSubmit={submit} className={compact ? "space-y-3" : "space-y-3"}>
      <div className={compact ? "flex flex-col gap-3" : "flex flex-col gap-3 sm:flex-row"}>
        <input className="input sm:flex-[1.2]" placeholder="yourcompany.com" value={domain} onChange={(e) => setDomain(e.target.value)} required aria-label="Your website" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} />
        <input className="input sm:flex-1" type="email" placeholder="Email for a copy (optional)" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email for a copy of your results (optional)" autoComplete="email" />
        <input className="hidden" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} aria-hidden />
        <button className="btn-accent whitespace-nowrap" disabled={busy}>
          {busy ? "Starting…" : "Check my AI visibility"}
        </button>
      </div>
      {email.trim() && (
        <label className="flex items-start gap-2 text-xs text-muted">
          <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>Also send me a few tips about my results and a reminder before the launch price ends. Unsubscribe in one click.</span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <p className="text-xs text-muted">Free · no sign-up · results in about 60 seconds. 5 buyer questions on 2 AI engines. Add your email if you want a copy.</p>
    </form>
  );
}
