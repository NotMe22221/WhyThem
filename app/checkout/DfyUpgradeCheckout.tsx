"use client";

import { useEffect, useRef, useState } from "react";
import { GUARANTEE } from "@/lib/guarantee";
import { dollars } from "@/lib/ladder";
import { IconArrowLeft, IconCheck, IconClock, IconLock } from "@/components/app/icons";
import { Spinner } from "@/components/app/checkout-parts";

/** What the upgrade adds on top of the Pro Report the buyer already has. */
const WORK = [
  "Your comparison page and FAQ page, written from your Pro Report and your own facts, ready to publish",
  "Personalised pitches to the editors of the top 5 pages AI cites in your category, with a follow-up",
  "A recorded walkthrough of your results and what to do next",
];

/** Pro Report -> Done-for-you: one screen, no questions to re-check, the Pro payment counted. */
export function DfyUpgradeCheckout(props: {
  reportId: string;
  token: string;
  brand: string;
  domain: string;
  email: string | null;
  dfyCents: number;
  creditCents: number;
  toPayCents: number;
  priceToken: string;
  slotNote?: string | null;
  reportHref: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ dfyFor: props.reportId, token: props.token, priceToken: props.priceToken }),
      });
      const data = await res.json().catch(() => ({ error: `Something went wrong (error ${res.status}). Please try again.` }));
      if (!res.ok || !data.url) throw new Error(`${data.error ?? "Couldn't start checkout."}${data.detail ? ` (Stripe says: ${data.detail})` : ""}`);
      window.location.href = data.url;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const toPay = dollars(props.toPayCents);
  return (
    <div className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:pt-12">
      <a href={props.reportHref} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <IconArrowLeft className="h-4 w-4" /> Back to your report
      </a>
      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Done-for-you for {props.brand}: {toPay}
          </h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
            {props.creditCents > 0 ? (
              <>
                <span className="font-medium text-foreground">Your {dollars(props.creditCents)} Pro payment counts.</span>{" "}
              </>
            ) : null}
            We work from the Pro Report you already have for <span className="break-words">{props.domain}</span>: nothing to re-run, no questions to check again.
          </p>

          <section aria-labelledby="dfy-work-h" className="card mt-6 max-w-xl p-5 sm:p-6">
            <h2 id="dfy-work-h" className="text-base font-semibold">
              What we do, within 7 days
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {WORK.map((w) => (
                <li key={w} className="flex gap-2.5">
                  <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
            <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">
              After you pay, we email you to check two details: anything that changed recently, and which competitor you most want to be compared against. This doesn&apos;t use up
              your free re-run.
            </p>
          </section>
        </div>

        <aside aria-labelledby="dfy-sum-h">
          <form onSubmit={pay} className="card p-5 sm:p-6">
            <h2 id="dfy-sum-h" className="text-base font-semibold">
              Order summary
            </h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="min-w-0">
                  Done-for-you
                  <span className="block truncate text-xs text-muted">{props.domain}</span>
                </dt>
                <dd className="tabular-nums">{dollars(props.dfyCents)}</dd>
              </div>
              {props.creditCents > 0 && (
                <div className="flex justify-between gap-3 text-emerald-800">
                  <dt>Your Pro Report payment</dt>
                  <dd className="tabular-nums">−{dollars(props.creditCents)}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
                <dt className="font-semibold">Total</dt>
                <dd className="text-2xl font-semibold tabular-nums">{toPay}</dd>
              </div>
            </dl>
            {props.slotNote && <p className="mt-2 text-xs font-medium text-accent">Done-for-you: {props.slotNote}. The price is set when you pay.</p>}
            {props.email && (
              <p className="mt-4 text-sm text-muted">
                Updates go to <span className="break-words font-medium text-foreground">{props.email}</span>
              </p>
            )}
            {error && (
              <p ref={errorRef} tabIndex={-1} role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 outline-none">
                {error}
              </p>
            )}
            <button className="btn-primary mt-5 w-full aria-disabled:cursor-wait aria-disabled:opacity-70" aria-disabled={busy || undefined}>
              {busy && <Spinner />}
              {busy ? "Starting secure checkout…" : `Pay ${toPay}`}
            </button>
            <ul className="mt-5 space-y-2 text-xs leading-relaxed text-muted">
              <li className="flex gap-2">
                <IconLock className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>Secure payment by Stripe. One-time payment, no subscription.</span>
              </li>
              <li className="flex gap-2">
                <IconClock className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>Delivered within 7 days of purchase.</span>
              </li>
              <li className="flex gap-2">
                <IconCheck className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>
                  {GUARANTEE.dfy}{" "}
                  <a href="/legal/refunds" className="underline underline-offset-2 hover:text-foreground" target="_blank">
                    Refund policy
                  </a>
                  .
                </span>
              </li>
            </ul>
          </form>
        </aside>
      </div>
    </div>
  );
}
