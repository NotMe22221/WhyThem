"use client";

import { useEffect, useRef, useState } from "react";
import { GUARANTEE } from "@/lib/guarantee";
import { dollars } from "@/lib/ladder";
import { IconArrowLeft, IconCheck, IconClock, IconLock } from "@/components/app/icons";
import { Spinner } from "@/components/app/checkout-parts";

const fmt = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** A $39 re-run of the newest report in a chain: one screen, nothing to re-check, compared with that report. */
export function RerunCheckout(props: {
  reportId: string;
  token: string;
  brand: string;
  domain: string;
  email: string | null;
  kind: "snapshot" | "pro";
  questions: number;
  competitors: number;
  reportDate: string;
  priceCents: number;
  /** Snapshot only: the honest alternative, Pro with what they paid counted. */
  upgrade: { toPayCents: number; creditCents: number; href: string } | null;
  /** Opened from "Use it" on /refer. */
  creditAsked: boolean;
  /** A friend-referral reward is ready: this re-run is free. */
  rewardReady: boolean;
  reportHref: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  const free = props.creditAsked && props.rewardReady;

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rerunOf: props.reportId, token: props.token, ...(free ? { credit: true } : {}) }),
      });
      const data = await res.json().catch(() => ({ error: `Something went wrong (error ${res.status}). Please try again.` }));
      if (!res.ok || !data.url) throw new Error(`${data.error ?? "Couldn't start the re-run."}${data.detail ? ` (Stripe says: ${data.detail})` : ""}`);
      window.location.href = data.url;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const price = dollars(props.priceCents);
  const date = fmt(props.reportDate);
  const total = free ? "$0" : price;
  return (
    <div className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:pt-12">
      <a href={props.reportHref} className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <IconArrowLeft className="h-4 w-4" /> Back to your report
      </a>
      <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Re-run for <span className="break-words">{props.brand}</span>: {free ? "free" : price}
          </h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
            The same {props.questions} questions and {props.competitors} competitors, asked again on every engine, then compared with your {date} report: clear changes vs normal
            variation.
          </p>
          {free && (
            <p className="mt-3 max-w-xl rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
              This one is on us: a friend you referred kept their report. Thank you.
            </p>
          )}
          {props.creditAsked && !props.rewardReady && (
            <p role="status" className="mt-3 max-w-xl rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              No free re-run is ready yet. A reward unlocks 8 days after your friend&apos;s purchase, if they keep it. You can still run one now for {price}.
            </p>
          )}

          <section aria-labelledby="rr-what-h" className="card mt-6 max-w-xl p-5 sm:p-6">
            <h2 id="rr-what-h" className="text-base font-semibold">
              What you get
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {[
                `A fresh ${props.kind === "pro" ? "Pro Report" : "Snapshot"} for ${props.domain}: your site read again, every question asked again`,
                `"What changed" against your ${date} report, with each change marked as clear or within normal variation`,
                "Your action plan carried over: fixes you ticked off stay ticked",
              ].map((w) => (
                <li key={w} className="flex gap-2.5">
                  <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <span>{w}</span>
                </li>
              ))}
            </ul>
          </section>

          {props.upgrade && !free && (
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted">
              Or{" "}
              <a href={props.upgrade.href} className="font-medium text-foreground underline underline-offset-2">
                upgrade to Pro for {dollars(props.upgrade.toPayCents)}
              </a>{" "}
              {props.upgrade.creditCents > 0 ? `(your ${dollars(props.upgrade.creditCents)} counts)` : ""}: 50 questions, and a re-run included.
            </p>
          )}
        </div>

        <aside aria-labelledby="rr-sum-h">
          <form onSubmit={pay} className="card p-5 sm:p-6">
            <h2 id="rr-sum-h" className="text-base font-semibold">
              Order summary
            </h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="min-w-0">
                  Re-run with before/after
                  <span className="block truncate text-xs text-muted">{props.domain}</span>
                </dt>
                <dd className="tabular-nums">{price}</dd>
              </div>
              {free && (
                <div className="flex justify-between gap-3 text-emerald-800">
                  <dt>Friend referral reward</dt>
                  <dd className="tabular-nums">−{price}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
                <dt className="font-semibold">Total</dt>
                <dd className="text-2xl font-semibold tabular-nums">{total}</dd>
              </div>
            </dl>
            {props.email && (
              <p className="mt-4 text-sm text-muted">
                The link goes to <span className="break-words font-medium text-foreground">{props.email}</span>
              </p>
            )}
            {error && (
              <p ref={errorRef} tabIndex={-1} role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 outline-none">
                {error}
              </p>
            )}
            <button className="btn-primary mt-5 w-full aria-disabled:cursor-wait aria-disabled:opacity-70" aria-disabled={busy || undefined}>
              {busy && <Spinner />}
              {busy ? (free ? "Starting your re-run…" : "Starting secure checkout…") : free ? "Start my free re-run" : `Pay ${price} and re-run`}
            </button>
            <ul className="mt-5 space-y-2 text-xs leading-relaxed text-muted">
              {!free && (
                <li className="flex gap-2">
                  <IconLock className="mt-px h-3.5 w-3.5 shrink-0" />
                  <span>Secure payment by Stripe. One-time payment, no subscription.</span>
                </li>
              )}
              <li className="flex gap-2">
                <IconClock className="mt-px h-3.5 w-3.5 shrink-0" />
                <span>Ready in about 10 minutes. We email you the link.</span>
              </li>
              {!free && (
                <li className="flex gap-2">
                  <IconCheck className="mt-px h-3.5 w-3.5 shrink-0" />
                  <span>
                    {GUARANTEE.long}{" "}
                    <a href="/legal/refunds" className="underline underline-offset-2 hover:text-foreground" target="_blank">
                      Refund policy
                    </a>
                    .
                  </span>
                </li>
              )}
            </ul>
          </form>
        </aside>
      </div>
    </div>
  );
}
