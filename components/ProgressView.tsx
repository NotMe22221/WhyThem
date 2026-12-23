"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type P = { step: string; done: number; total: number; messages: { at: string; text: string }[] };

const STEPS: [string, string][] = [
  ["site_analysis", "Reading your website"],
  ["prompting", "Writing your buyers' questions"],
  ["running_engines", "Asking the AI engines"],
  ["extracting", "Reading every answer"],
  ["scoring", "Scoring and mapping sources"],
  ["recommending", "Building your fix plan"],
];

export function ProgressView({ id, token, initial, title, estimate, emailed = true }: { id: string; token: string; initial: P | null; title: string; estimate?: string; emailed?: boolean }) {
  const router = useRouter();
  const [p, setP] = useState<P | null>(initial);
  const [status, setStatus] = useState<string>(initial?.step ?? "queued");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/report/${id}?t=${encodeURIComponent(token)}`, { cache: "no-store" });
        const data = await res.json().catch(() => ({ error: res.ok ? "Unexpected reply from the server." : `Something went wrong (error ${res.status}). Please try again.` }));
        if (stop) return;
        setP(data.progress);
        setStatus(data.status);
        if (data.status === "complete") return router.refresh();
        if (data.status === "failed") return setError(data.error);
      } catch {}
      if (!stop) setTimeout(tick, 2500);
    };
    const t = setTimeout(tick, 1500);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [id, token, router]);

  const idx = STEPS.findIndex(([k]) => k === status);
  return (
    <div className="mx-auto max-w-2xl px-5 py-20">
      <p className="eyebrow">Working on it</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h1>
      {estimate && <p className="mt-2 text-sm text-muted">{estimate}</p>}
      <p className="sr-only" aria-live="polite">
        {status === "complete" ? "Your report is ready." : idx >= 0 ? `Step ${idx + 1} of ${STEPS.length}: ${STEPS[idx][1]}` : "Queued"}
      </p>
      <div className="card mt-8 p-6">
        <ol className="space-y-3">
          {STEPS.map(([k, label], i) => {
            const state = status === "complete" || i < idx ? "done" : i === idx ? "active" : "todo";
            return (
              <li key={k} className="flex items-center gap-3 text-sm">
                <span
                  className={`grid h-6 w-6 place-items-center rounded-full text-xs ${
                    state === "done" ? "bg-accent text-white" : state === "active" ? "border-2 border-accent" : "border border-line text-muted"
                  }`}
                >
                  {state === "done" ? "✓" : i + 1}
                </span>
                <span className={state === "todo" ? "text-muted" : ""}>{label}</span>
                {k === "running_engines" && state === "active" && p?.total ? (
                  <span className="ml-auto font-mono text-xs text-muted">
                    {p.done}/{p.total}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
        {p?.step === "running_engines" && p.total > 0 && (
          <div
            className="mt-5 h-1.5 overflow-hidden rounded-full bg-stone-100"
            role="progressbar"
            aria-label="AI answers collected"
            aria-valuemin={0}
            aria-valuemax={p.total}
            aria-valuenow={p.done}
          >
            <div className="h-full bg-accent transition-all motion-reduce:transition-none" style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} />
          </div>
        )}
        <div className="mt-6 space-y-1 border-t border-line pt-4 font-mono text-xs text-muted">
          {(p?.messages ?? []).slice(-6).map((m) => (
            <p key={m.at + m.text}>› {m.text}</p>
          ))}
        </div>
        {error && (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
      <p className="mt-6 text-sm text-muted">
        {emailed
          ? "It's safe to close this page. We'll email you the link when it's ready, and this page updates by itself."
          : "This page updates by itself. Bookmark it to come back to your results later."}
      </p>
    </div>
  );
}
