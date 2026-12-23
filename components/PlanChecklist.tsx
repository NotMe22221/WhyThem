"use client";
import { useState } from "react";
import { IconChevron } from "@/components/app/icons";

type Task = { id: string; group: string; title: string; detail: string; due: string; meta: string };

export function PlanChecklist({ id, token, tasks, initial }: { id: string; token: string; tasks: Task[]; initial: Record<string, boolean> }) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const done = tasks.filter((t) => state[t.id]).length;
  const groups = [...new Set(tasks.map((t) => t.group))];

  async function toggle(taskId: string, value: boolean) {
    setState((s) => ({ ...s, [taskId]: value }));
    setError(null);
    const res = await fetch(`/api/plan/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: token, taskId, done: value }) }).catch(() => null);
    if (!res?.ok) {
      setState((s) => ({ ...s, [taskId]: !value }));
      setError("Couldn't save that change. Check your connection and try again.");
    }
  }

  return (
    <div>
      <div className="card p-5">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium tabular-nums" aria-live="polite">
            {done} of {tasks.length} done
          </span>
          <span className="tabular-nums text-muted">{tasks.length ? Math.round((done / tasks.length) * 100) : 0}%</span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100" role="progressbar" aria-label="Plan progress" aria-valuemin={0} aria-valuemax={tasks.length} aria-valuenow={done}>
          <div className="h-full rounded-full bg-accent transition-all motion-reduce:transition-none" style={{ width: `${tasks.length ? (done / tasks.length) * 100 : 0}%` }} />
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        )}
      </div>
      {groups.map((g, gi) => {
        const list = tasks.filter((t) => t.group === g);
        const left = list.filter((t) => !state[t.id]).length;
        return (
          <section key={g} className="mt-10" aria-labelledby={`plan-g${gi}`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={`plan-g${gi}`} className="text-lg font-semibold tracking-tight">
                {g}
              </h2>
              <span className="text-sm tabular-nums text-muted">{left ? `${left} to do` : "All done"}</span>
            </div>
            <ul className="mt-3 space-y-3">
              {list.map((t) => {
                const on = !!state[t.id];
                return (
                  <li key={t.id} className={`card transition-colors ${on ? "bg-surface-muted" : ""}`}>
                    <label className="flex cursor-pointer gap-3.5 p-4 pb-2 sm:px-5">
                      <input type="checkbox" className="mt-0.5 !h-5 !w-5 shrink-0" checked={on} onChange={(e) => toggle(t.id, e.target.checked)} />
                      <span className="min-w-0">
                        <span className={`font-medium leading-snug ${on ? "text-muted line-through decoration-line-strong" : ""}`}>{t.title}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span>{t.meta}</span>
                          <span className="badge-outline">Due {new Date(t.due).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                        </span>
                      </span>
                    </label>
                    <details className="group pb-2 pl-[3.125rem] pr-4 sm:pl-[3.375rem] sm:pr-5">
                      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
                        How to do it
                        <IconChevron className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
                      </summary>
                      <p className="mb-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">{t.detail}</p>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
