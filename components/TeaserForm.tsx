"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export function TeaserForm({ source = "organic", compact = false }: { source?: string; compact?: boolean }) {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/teaser", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ domain, email, company, source }) });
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
        <input className="input sm:flex-[1.2]" placeholder="yourcompany.com" value={domain} onChange={(e) => setDomain(e.target.value)} required aria-label="Your website" />
        <input className="input sm:flex-1" type="email" placeholder="you@yourcompany.com" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Work email" />
        <input className="hidden" tabIndex={-1} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} aria-hidden />
        <button className="btn-accent whitespace-nowrap" disabled={busy}>
          {busy ? "Starting…" : "Run a free check"}
        </button>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <p className="text-xs text-muted">Free quick check: 5 buyer questions on 2 AI engines. No card needed. We&apos;ll email you the result.</p>
    </form>
  );
}
