"use client";
import { useId, useRef, useState } from "react";
import { CheckIcon, LockIcon } from "@/components/ui/icons";

export type AgencyPack = { tier: string; name: string; price: string; perReport: string; includes: string };

export const AGENCY_PACKS: AgencyPack[] = [
  { tier: "agency3", name: "Starter: 3 reports", price: "$129", perReport: "$43 per report", includes: "3 Snapshot reports + 6 quick checks" },
  { tier: "agency10", name: "10-report pack", price: "$399", perReport: "$39.90 per report", includes: "10 Snapshot reports + 20 quick checks" },
  { tier: "agency25", name: "25-report pack", price: "$999", perReport: "Under $40 per report", includes: "25 Snapshot + 5 Pro reports + 50 quick checks" },
];

/** One checkout form for every agency pack: pick a pack, then email and agency website. */
export function AgencyBuyForm({ packs = AGENCY_PACKS, defaultTier = "agency10" }: { packs?: AgencyPack[]; defaultTier?: string }) {
  const id = useId();
  const emailRef = useRef<HTMLInputElement>(null);
  const [tier, setTier] = useState(defaultTier);
  const [email, setEmail] = useState("");
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pack = packs.find((p) => p.tier === tier) ?? packs[0];
  const errId = `${id}-error`;

  return (
    <form
      className="card p-5 sm:p-7"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const res = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tier: pack.tier, email, agencyDomain: site, consent }) });
          const data = await res.json().catch(() => ({ error: res.ok ? "Unexpected reply from the server." : `Something went wrong (error ${res.status}). Please try again.` }));
          if (!res.ok || !data.url) throw new Error(`${data.error ?? "Couldn't start checkout."}${data.detail ? ` (Stripe says: ${data.detail})` : ""}`);
          window.location.href = data.url;
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
          emailRef.current?.focus();
        }
      }}
    >
      <fieldset>
        <legend className="field-label">Choose a pack</legend>
        <div className="mt-1 grid gap-3 md:grid-cols-3">
          {packs.map((p) => (
            <label
              key={p.tier}
              className="relative flex cursor-pointer flex-col rounded-xl border border-line-strong bg-white p-4 transition-[border-color,box-shadow] hover:border-[#8f8a82] has-checked:border-foreground has-checked:ring-1 has-checked:ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
            >
              <input type="radio" name={`${id}-pack`} value={p.tier} checked={tier === p.tier} onChange={() => setTier(p.tier)} className="sr-only" />
              <span className="flex items-start justify-between gap-2">
                <span className="font-medium">{p.name}</span>
                <span
                  aria-hidden
                  className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border ${tier === p.tier ? "border-foreground bg-foreground text-white" : "border-line-strong"}`}
                >
                  {tier === p.tier ? <CheckIcon size={12} /> : null}
                </span>
              </span>
              <span className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{p.price}</span>
              <span className="mt-1 text-sm font-medium text-accent-ink">{p.perReport}</span>
              <span className="mt-2 text-sm leading-snug text-muted">{p.includes}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${id}-email`} className="field-label">
            Work email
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
            aria-describedby={`${id}-site-help`}
          />
          <p id={`${id}-site-help`} className="field-help">
            We&apos;ll pull your logo and colours; you check them before your first report.
          </p>
        </div>
      </div>
      <label className="mt-4 flex items-start gap-2.5 text-[13px] leading-snug text-muted">
        <input type="checkbox" className="mt-0.5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>If I don&apos;t finish, email me a link to my saved checkout, plus one reminder a day later. Unsubscribe in one click.</span>
      </label>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="inline-flex items-center gap-1.5 text-[13px] text-muted">
          <LockIcon size={13} />
          Secure payment by Stripe. One-time, no subscription.
        </p>
        <button className="btn-primary w-full sm:w-auto" disabled={busy}>
          {busy ? "Starting checkout…" : `Buy the ${pack.name} · ${pack.price}`}
        </button>
      </div>
      {error && (
        <p id={errId} role="alert" className="field-error">
          {error}
        </p>
      )}
    </form>
  );
}
