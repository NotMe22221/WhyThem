"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IconAlert, IconCheck, IconMail, IconRefresh } from "@/components/app/icons";
import { Spinner } from "@/components/app/checkout-parts";
import { ResultEmailCapture } from "@/components/ResultEmailCapture";
import { POLL_TIMEOUT_MS, RECONNECT_AFTER_FAILURES, pollDelay } from "@/lib/poll";

type P = {
  step: string;
  done: number;
  total: number;
  messages: { at: string; text: string }[];
};

const STEPS: [string, string][] = [
  ["site_analysis", "Reading your website"],
  ["prompting", "Writing your buyers' questions"],
  ["running_engines", "Asking the AI engines"],
  ["extracting", "Reading every answer"],
  ["scoring", "Scoring and mapping sources"],
  ["recommending", "Building your fix plan"],
];

export function ProgressView({
  id,
  token,
  initial,
  title,
  estimate,
  emailed = true,
  domain,
  kind = "paid",
  initialStatus,
  supportEmail,
  canCaptureEmail = false,
}: {
  id: string;
  token: string;
  initial: P | null;
  title: string;
  estimate?: string;
  emailed?: boolean;
  /** Needed for "Try again" on a failed free check. */
  domain?: string;
  /** "teaser" = free check (can simply be re-run); "paid" = a purchased report (route to support). */
  kind?: "teaser" | "paid";
  initialStatus?: string;
  supportEmail?: string | null;
  /** Free check, owner, no email yet: offer to email the result so closing the tab doesn't lose it. */
  canCaptureEmail?: boolean;
}) {
  const router = useRouter();
  const [p, setP] = useState<P | null>(initial);
  const [status, setStatus] = useState<string>(initialStatus ?? initial?.step ?? "queued");
  const [retry, setRetry] = useState<{ busy: boolean; error: string | null }>({
    busy: false,
    error: null,
  });
  const [failures, setFailures] = useState(0);
  const [captured, setCaptured] = useState(false);
  const failRef = useRef(0);

  // Poll for progress. Each request times out (a hung request after a network switch or a backgrounded app would
  // otherwise stop polling for good), failures back off 2.5s, 5s, then 10s, and coming back to the tab or back
  // online polls at once.
  useEffect(() => {
    if (initialStatus === "failed") return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight = false;
    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (!stop) timer = setTimeout(tick, ms);
    };
    const tick = async () => {
      if (stop || inFlight) return;
      inFlight = true;
      clearTimeout(timer);
      const ctrl = new AbortController();
      const abort = setTimeout(() => ctrl.abort(), POLL_TIMEOUT_MS);
      try {
        const res = await fetch(`/api/report/${id}?t=${encodeURIComponent(token)}`, { cache: "no-store", signal: ctrl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (stop) return;
        failRef.current = 0;
        setFailures(0);
        if (data.progress !== undefined) setP(data.progress);
        if (data.status) setStatus(data.status);
        if (data.status === "complete") return router.refresh();
        if (data.status === "failed") return;
      } catch {
        if (stop) return;
        failRef.current++;
        setFailures(failRef.current);
      } finally {
        clearTimeout(abort);
        inFlight = false;
      }
      schedule(pollDelay(failRef.current));
    };
    const now = () => {
      if (document.visibilityState === "visible") void tick();
    };
    document.addEventListener("visibilitychange", now);
    window.addEventListener("online", now);
    schedule(1500);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", now);
      window.removeEventListener("online", now);
    };
  }, [id, token, router, initialStatus]);

  async function runAgain() {
    if (!domain || retry.busy) return;
    setRetry({ busy: true, error: null });
    const res = await fetch("/api/teaser", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ domain, source: "retry" }),
    }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (res?.ok && data?.id) return router.push(`/t/${data.id}?t=${data.token}`);
    setRetry({
      busy: false,
      error: data?.error ?? "Couldn't start a new check. Please try again in a minute.",
    });
  }

  if (status === "failed") {
    const free = kind === "teaser";
    return (
      <div className="mx-auto max-w-2xl px-5 pb-24 pt-14 sm:pt-20">
        <div role="alert">
          <p className="badge-danger gap-1.5">
            <IconAlert className="h-3.5 w-3.5" /> {free ? "Check didn't finish" : "Report didn't finish"}
          </p>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance">
            {free ? `We couldn't finish the check for ${domain ?? "this site"}` : "We hit a problem building your report"}
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            {free
              ? "This sometimes happens when a site blocks our reader or an AI engine is briefly down. Running it again usually works."
              : "Your payment is safe. Get in touch and we'll fix the run and send you the report. If it isn't delivered within 24 hours of payment, you get a full refund on request."}
          </p>
        </div>
        {(free || supportEmail) && (
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {free ? (
              <>
                {domain && (
                  <button className="btn-primary aria-disabled:cursor-wait aria-disabled:opacity-70" aria-disabled={retry.busy || undefined} onClick={runAgain}>
                    {retry.busy ? <Spinner /> : <IconRefresh />}
                    {retry.busy ? "Starting…" : "Try again"}
                  </button>
                )}
                <Link href="/#check" className="btn-ghost">
                  Check a different website
                </Link>
              </>
            ) : supportEmail ? (
              <a href={`mailto:${supportEmail}?subject=${encodeURIComponent(`Report ${id} didn't finish`)}`} className="btn-primary">
                <IconMail /> Email {supportEmail}
              </a>
            ) : null}
          </div>
        )}
        {retry.error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {retry.error}
          </p>
        )}
        {!free && (
          <p className="mt-6 text-sm text-muted">
            {supportEmail ? "Or simply reply to your order email." : "Reply to your order confirmation email and we'll take it from there."} Mention reference{" "}
            <span className="font-mono text-foreground">{id.slice(0, 8)}</span>.
          </p>
        )}
      </div>
    );
  }

  const idx = STEPS.findIndex(([k]) => k === status);
  // Stays mounted after sending, so the "Sent" confirmation remains on screen.
  const offerEmail = canCaptureEmail && kind === "teaser" && !emailed;
  const pctDone = p?.step === "running_engines" && p.total > 0 ? Math.round((p.done / p.total) * 100) : null;
  return (
    <div className="mx-auto max-w-2xl px-5 pb-24 pt-14 sm:pt-20">
      <p className="badge-accent gap-1.5">
        <span aria-hidden className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent/60 motion-reduce:hidden" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-accent" />
        </span>
        {idx < 0 ? "Queued" : "Working on it"}
      </p>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance">{title}</h1>
      {estimate && <p className="mt-2 text-[15px] text-muted">{estimate}</p>}
      <p className="sr-only" aria-live="polite">
        {status === "complete" ? "Your report is ready." : idx >= 0 ? `Step ${idx + 1} of ${STEPS.length}: ${STEPS[idx][1]}` : "Queued"}
      </p>
      <div className="card mt-8 p-5 sm:p-6">
        <ol className="space-y-3.5">
          {STEPS.map(([k, label], i) => {
            const state = status === "complete" || i < idx ? "done" : i === idx ? "active" : "todo";
            return (
              <li key={k} className="flex items-center gap-3 text-sm" aria-current={state === "active" ? "step" : undefined}>
                <span
                  aria-hidden
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs tabular-nums ${
                    state === "done" ? "bg-accent text-white" : state === "active" ? "text-accent" : "border border-line text-muted"
                  }`}
                >
                  {state === "done" ? <IconCheck className="h-3.5 w-3.5" /> : state === "active" ? <Spinner className="h-5 w-5" /> : i + 1}
                </span>
                <span className={state === "todo" ? "text-muted" : state === "active" ? "font-medium" : ""}>{label}</span>
                {k === "running_engines" && state === "active" && p?.total ? (
                  <span className="ml-auto font-mono text-xs tabular-nums text-muted">
                    {p.done}/{p.total}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
        {pctDone !== null && (
          <div
            className="mt-5 h-1.5 overflow-hidden rounded-full bg-stone-100"
            role="progressbar"
            aria-label="AI answers collected"
            aria-valuemin={0}
            aria-valuemax={p!.total}
            aria-valuenow={p!.done}
          >
            <div className="h-full rounded-full bg-accent transition-all motion-reduce:transition-none" style={{ width: `${pctDone}%` }} />
          </div>
        )}
        {(p?.messages ?? []).length > 0 && (
          <div className="mt-6 space-y-1 border-t border-line pt-4 font-mono text-xs leading-relaxed text-muted" aria-hidden>
            {(p?.messages ?? []).slice(-5).map((m) => (
              <p key={m.at + m.text} className="truncate">
                {m.text}
              </p>
            ))}
          </div>
        )}
      </div>
      {failures >= RECONNECT_AFTER_FAILURES && (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-amber-900">
          <Spinner className="h-4 w-4" /> Reconnecting… your report keeps building on our side.
        </p>
      )}
      <p className="mt-6 flex gap-2.5 text-sm leading-relaxed text-muted">
        <IconMail className="mt-0.5 h-4 w-4" />
        <span>
          {emailed || captured
            ? "It's safe to close this page. We'll email you the link when it's ready, and this page updates by itself."
            : offerEmail
              ? "Keep this tab open, or add your email and we'll send the link."
              : "This page updates by itself. Keep this tab open to see the results."}
        </span>
      </p>
      {offerEmail && <ResultEmailCapture id={id} token={token} variant="progress" onDone={() => setCaptured(true)} />}
    </div>
  );
}
