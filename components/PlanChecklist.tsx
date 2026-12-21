"use client";
import { useState } from "react";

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
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">
            {done} of {tasks.length} done
          </span>
          <span className="text-muted">{tasks.length ? Math.round((done / tasks.length) * 100) : 0}%</span>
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
      {groups.map((g) => (
        <section key={g} className="mt-8">
          <h2 className="text-lg font-semibold">{g}</h2>
          <ul className="mt-3 space-y-3">
            {tasks
              .filter((t) => t.group === g)
              .map((t) => (
                <li key={t.id} className={`card p-4 ${state[t.id] ? "opacity-70" : ""}`}>
                  <label className="flex cursor-pointer gap-3">
                    <input type="checkbox" className="mt-1 h-5 w-5 shrink-0 accent-[var(--accent)]" checked={!!state[t.id]} onChange={(e) => toggle(t.id, e.target.checked)} />
                    <span className="min-w-0">
                      <span className={`font-medium ${state[t.id] ? "line-through" : ""}`}>{t.title}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {t.meta} · due {new Date(t.due).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </span>
                    </span>
                  </label>
                  <details className="ml-8 mt-2">
                    <summary className="cursor-pointer text-sm text-muted">How to do it</summary>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{t.detail}</p>
                  </details>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
