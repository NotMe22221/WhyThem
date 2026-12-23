"use client";
import { useState } from "react";

export function AgencyBuyForm({ tier, name, price, note, featured }: { tier: string; name: string; price: string; note: string; featured?: boolean }) {
  const [email, setEmail] = useState("");
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className={`card p-6 ${featured ? "ring-2 ring-accent" : ""}`}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const res = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tier, email, agencyDomain: site, consent }) });
          const data = await res.json().catch(() => ({ error: res.ok ? "Unexpected reply from the server." : `Something went wrong (error ${res.status}). Please try again.` }));
          if (!res.ok || !data.url) throw new Error(`${data.error ?? "Couldn't start checkout."}${data.detail ? ` (Stripe says: ${data.detail})` : ""}`);
          window.location.href = data.url;
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <p className="font-medium">{name}</p>
      <p className="mt-1 text-3xl font-semibold">{price}</p>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <div className="mt-5 space-y-3">
        <input className="input" type="email" placeholder="you@agency.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="input" placeholder="agency.com (we'll pull your logo and colours)" value={site} onChange={(e) => setSite(e.target.value)} required />
        <label className="flex items-start gap-2 text-xs text-muted">
          <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          <span>Email me a link to finish if I don&apos;t complete checkout. Unsubscribe in one click.</span>
        </label>
        <button className={featured ? "btn-accent w-full" : "btn-primary w-full"} disabled={busy}>
          {busy ? "Starting checkout…" : `Buy the ${name}`}
        </button>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
    </form>
  );
}
