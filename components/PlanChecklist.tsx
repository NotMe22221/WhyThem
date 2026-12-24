"use client";
import { useState } from "react";
import { IconChevron, IconLock } from "@/components/app/icons";

type Task = { id: string; group: string; title: string; detail: string; due: string; meta: string; locked?: boolean };

export function PlanChecklist({
  id,
  token,
  tasks: all,
  initial,
  lockedNote = "In the Pro Report",
}: {
  id: string;
  token: string;
  tasks: Task[];
  initial: Record<string, boolean>;
  /** Label next to tasks a free check doesn't include. */
  lockedNote?: string;
}) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  // Progress only counts the tasks this plan actually includes.
  const tasks = all.filter((t) => !t.locked);
  const done = tasks.filter((t) => state[t.id]).length;
  const groups = [...new Set(all.map((t) => t.group))];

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
        const list = all.filter((t) => t.group === g);
        const open = list.filter((t) => !t.locked);
        const left = open.filter((t) => !state[t.id]).length;
        return (
          <section key={g} className="mt-10" aria-labelledby={`plan-g${gi}`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={`plan-g${gi}`} className="text-lg font-semibold tracking-tight">
                {g}
              </h2>
              <span className="text-sm tabular-nums text-muted">{open.length === 0 ? "In the Pro Report" : left ? `${left} to do` : "All done"}</span>
            </div>
            <ul className="mt-3 space-y-3">
              {list.map((t) => {
                if (t.locked)
                  return (
                    <li key={t.id} className="card flex gap-3.5 bg-surface-muted p-4 sm:px-5">
                      <IconLock className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
                      <span className="min-w-0">
                        <span className="font-medium leading-snug text-ink-soft">{t.title}</span>
                        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          <span>{t.meta}</span>
                          <span className="badge-outline">{lockedNote}</span>
                        </span>
                      </span>
                    </li>
                  );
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
