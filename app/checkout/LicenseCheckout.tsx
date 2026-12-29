"use client";

import { useEffect, useRef, useState } from "react";
import { IconCheck, IconLock } from "@/components/app/icons";
import { Spinner } from "@/components/app/checkout-parts";
import { LICENSE_COPY } from "@/lib/offer-copy";
import { dollars } from "@/lib/ladder";
import type { LicenseId, LicenseTier } from "@/lib/pipeline/presets";

export type LicenseOption = {
  id: LicenseId;
  tier: LicenseTier;
  label: string;
  reports: number;
  priceCents: number;
  perReportCents: number;
  /** Today's price of one report of this tier, and what N bought one by one would cost more. */
  singleCents: number;
  savingCents: number;
  /** Signed proof of the tier price this page showed (honoured for a short while if the ladder moves). */
  priceToken: string;
  /** "7 of 10 left at $49": the live ladder step for this tier, when there's something honest to say. */
  slotsLeft: number | null;
  nextCents: number | null;
};

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const name = (t: LicenseTier) => (t === "pro" ? "Pro Report" : "Snapshot");

/** Checkout for a report-credit license (?tier=lic_*): pick the license, enter the email the key goes to, pay. */
export function LicenseCheckout({ options, initial, step, perSlot }: { options: LicenseOption[]; initial: LicenseId; step: number; perSlot: number }) {
  const [id, setId] = useState<LicenseId>(initial);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const o = options.find((x) => x.id === id) ?? options[0];

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!EMAIL_RE.test(email.trim())) return setError("Enter the email the license key should go to.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tier: o.id, email: email.trim(), priceToken: o.priceToken || undefined }) });
      const data = await res.json().catch(() => ({ error: `Something went wrong (error ${res.status}). Please try again.` }));
      if (!res.ok || !data.url) throw new Error(`${data.error ?? "Couldn't start checkout."}${data.detail ? ` (Stripe says: ${data.detail})` : ""}`);
      window.location.assign(data.url);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  // Honest urgency only: what this license does to the live ladder, from the real counts.
  const ladderNote =
    o.slotsLeft != null && o.nextCents != null
      ? o.reports >= o.slotsLeft
        ? `${o.slotsLeft} ${name(o.tier)}${o.slotsLeft === 1 ? "" : "s"} left at ${dollars(o.singleCents)}, then ${dollars(o.nextCents)}. This license counts as ${o.reports} reports sold, so it fills this step: the next buyer pays more.`
        : `${o.slotsLeft} ${name(o.tier)}${o.slotsLeft === 1 ? "" : "s"} left at ${dollars(o.singleCents)}, then ${dollars(o.nextCents)}. This license counts as ${o.reports} of them.`
      : null;

  return (
    <div className="mx-auto max-w-5xl px-5 pb-20 pt-8 sm:pt-12">
      <p className="kicker">License</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Pay once, run reports any time</h1>
      <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
        One payment, one license key worth several reports. {LICENSE_COPY.promise} {LICENSE_COPY.lockIn}
      </p>
      <form onSubmit={pay} className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <fieldset className="min-w-0">
          <legend className="text-sm font-medium">Choose a license</legend>
          <div className="mt-3 grid gap-3">
            {options.map((x) => (
              <label
                key={x.id}
                className="relative flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-line bg-white p-4 transition hover:border-stone-400 has-checked:border-foreground has-checked:ring-1 has-checked:ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent sm:p-5"
              >
                <input type="radio" name="license" value={x.id} checked={id === x.id} onChange={() => setId(x.id)} className="sr-only" />
                <span className="min-w-0">
                  <span className="block font-medium">{x.label}</span>
                  <span className="block text-sm text-muted">
                    {dollars(x.perReportCents)} per report
                    {x.savingCents > 0 ? ` · ${dollars(x.savingCents)} less than ${x.reports} bought one by one` : ""}
                  </span>
                </span>
                <span className="text-2xl font-semibold tabular-nums">{dollars(x.priceCents)}</span>
              </label>
            ))}
          </div>
          <ul className="mt-6 space-y-2.5 text-sm leading-relaxed">
            {[
              `${o.reports} ${name(o.tier)}s, each the full ${name(o.tier)}${o.tier === "pro" ? " with its free re-run" : ""}`,
              "The key never expires while WhyThem operates",
              "Use it on any website: yours, a client's, one you're evaluating",
              "Share the key with your team or a client; each report goes to the email entered when it's run",
              "Check what's left and where it was used any time at whythem.dev/license",
            ].map((t) => (
              <li key={t} className="flex gap-2.5">
                <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </fieldset>

        <aside className="lg:pt-7">
          <div className="card p-5 sm:p-6">
            <h2 className="text-base font-semibold">Order summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="min-w-0">
                  {o.label}
                  <span className="block text-xs text-muted">
                    {o.reports} × {dollars(o.perReportCents)} per report
                  </span>
                </dt>
                <dd className="tabular-nums">{dollars(o.priceCents)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
                <dt className="font-semibold">Total</dt>
                <dd className="text-2xl font-semibold tabular-nums">{dollars(o.priceCents)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Priced from today&apos;s early-buyer {name(o.tier)} price ({dollars(o.singleCents)}). {LICENSE_COPY.rules} It counts as {o.reports} {name(o.tier)}s sold (prices go up $
              {step / 100} every {perSlot} reports sold). Promo codes, friend discounts and price holds don&apos;t apply.
            </p>
            {ladderNote && <p className="mt-3 rounded-lg bg-accent-soft px-3 py-2 text-[13px] leading-snug font-medium text-accent-ink">{ladderNote}</p>}
            <div className="mt-5">
              <label htmlFor="lic-email" className="field-label">
                Email for the license key
              </label>
              <input id="lic-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required autoComplete="email" />
            </div>
            {error && (
              <p ref={errorRef} tabIndex={-1} role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 outline-none">
                {error}
              </p>
            )}
            <button className="btn-primary mt-5 w-full aria-disabled:cursor-wait aria-disabled:opacity-70" aria-disabled={busy || undefined}>
              {busy && <Spinner />}
              {busy ? "Starting secure checkout…" : `Pay ${dollars(o.priceCents)}`}
            </button>
            <ul className="mt-5 space-y-2 text-xs leading-relaxed text-muted">
              <li className="flex gap-2">
                <IconLock className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>Secure payment by Stripe. One-time payment, no subscription.</span>
              </li>
              <li className="flex gap-2">
                <IconCheck className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>
                  {LICENSE_COPY.guarantee}{" "}
                  <a href="/legal/terms#licenses" className="underline underline-offset-2 hover:text-foreground" target="_blank">
                    License terms
                  </a>
                  .
                </span>
              </li>
              <li className="flex gap-2">
                <IconCheck className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>After payment your key is shown once on screen and emailed to you.</span>
              </li>
            </ul>
          </div>
        </aside>
      </form>
    </div>
  );
}
