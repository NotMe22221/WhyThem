"use client";
import { useEffect, useState } from "react";
import { IconCheck, IconChevron, IconLink, IconLock } from "@/components/app/icons";

type Task = {
  id: string;
  group: string;
  title: string;
  detail: string;
  due: string;
  meta: string;
  locked?: boolean;
  /** Ticked on the original report before this re-run (carried over). */
  carried?: boolean;
  /** Due after the re-run window closes. */
  afterRerun?: boolean;
};

const DAY = 864e5;
const fmtDue = (d: string) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function PlanChecklist({
  id,
  token,
  tokenParam = "t",
  tasks: all,
  initial,
  now,
  lockedNote = "In the Pro Report",
}: {
  id: string;
  token: string;
  /** Which token this page holds: the owner's (t) or the team link's (s). Both can tick tasks. */
  tokenParam?: "t" | "s";
  tasks: Task[];
  initial: Record<string, boolean>;
  /** Server time (ISO), so "Overdue" is the same on the server and in the browser. */
  now?: string;
  /** Label next to tasks a free check doesn't include. */
  lockedNote?: string;
}) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  // Progress only counts the tasks this plan actually includes.
  const tasks = all.filter((t) => !t.locked);
  const done = tasks.filter((t) => state[t.id]).length;
  // Overdue is fixed when the page loads, so ticking one off doesn't make it jump back into its group.
  const [overdue] = useState(() => overdueIds(tasks, initial, now ? Date.parse(now) : Date.now()));
  const groups = [...new Set(all.filter((t) => !overdue.has(t.id)).map((t) => t.group))];

  async function toggle(taskId: string, value: boolean) {
    setState((s) => ({ ...s, [taskId]: value }));
    setError(null);
    const res = await fetch(`/api/plan/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ [tokenParam]: token, taskId, done: value }),
    }).catch(() => null);
    if (!res?.ok) {
      setState((s) => ({ ...s, [taskId]: !value }));
      setError("Couldn't save that change. Check your connection and try again.");
    }
  }

  const row = (t: Task, opts: { showGroup?: boolean } = {}) => {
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
    const late = overdue.has(t.id) && !on;
    return (
      <li key={t.id} className={`card transition-colors ${on ? "bg-surface-muted" : ""}`}>
        <label className="flex cursor-pointer gap-3.5 p-4 pb-2 sm:px-5">
          <input type="checkbox" className="mt-0.5 !h-5 !w-5 shrink-0" checked={on} onChange={(e) => toggle(t.id, e.target.checked)} />
          <span className="min-w-0">
            <span className={`font-medium leading-snug [overflow-wrap:anywhere] ${on ? "text-muted line-through decoration-line-strong" : ""}`}>{t.title}</span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              {opts.showGroup && <span>{t.group} ·</span>}
              <span>{t.meta}</span>
              {late ? <span className="badge-warn">Overdue · was due {fmtDue(t.due)}</span> : <span className="badge-outline">Due {fmtDue(t.due)}</span>}
              {t.carried && on && (
                <span className="badge-accent">
                  <IconCheck className="h-3.5 w-3.5" aria-hidden /> Done before the re-run
                </span>
              )}
              {t.afterRerun && <span className="badge-outline">After your re-run</span>}
            </span>
          </span>
        </label>
        <details className="group pb-2 pl-[3.125rem] pr-4 sm:pl-[3.375rem] sm:pr-5">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
            How to do it
            <IconChevron className="h-4 w-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <p className="mb-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">{t.detail}</p>
        </details>
      </li>
    );
  };

  const overdueList = tasks.filter((t) => overdue.has(t.id));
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
      {overdueList.length > 0 && (
        <section className="mt-10" aria-labelledby="plan-overdue">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="plan-overdue" className="text-lg font-semibold tracking-tight">
              Overdue
            </h2>
            <span className="text-sm tabular-nums text-muted">{overdueList.filter((t) => !state[t.id]).length || "All"} {overdueList.some((t) => !state[t.id]) ? "to do" : "done"}</span>
          </div>
          <ul className="mt-3 space-y-3">{overdueList.map((t) => row(t, { showGroup: true }))}</ul>
        </section>
      )}
      {groups.map((g, gi) => {
        const list = all.filter((t) => t.group === g && !overdue.has(t.id));
        const open = list.filter((t) => !t.locked);
        const left = open.filter((t) => !state[t.id]).length;
        return (
          <section key={g} className="mt-10" aria-labelledby={`plan-g${gi}`}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 id={`plan-g${gi}`} className="text-lg font-semibold tracking-tight">
                {g}
              </h2>
              <span className="text-sm tabular-nums text-muted">{open.length === 0 ? lockedNote : left ? `${left} to do` : "All done"}</span>
            </div>
            <ul className="mt-3 space-y-3">{list.map((t) => row(t))}</ul>
          </section>
        );
      })}
    </div>
  );
}

/** Open tasks whose due day has passed (a task due today isn't overdue until tomorrow). Exported for tests. */
export function overdueIds(tasks: { id: string; due: string; locked?: boolean }[], state: Record<string, boolean>, now: number): Set<string> {
  return new Set(tasks.filter((t) => !t.locked && !state[t.id] && Date.parse(t.due) + DAY <= now).map((t) => t.id));
}

/** Copy a link; only says "Copied" when the browser really copied it, otherwise shows the link to select by hand. */
export function CopyLink({ url, label = "Copy team link", className = "btn-ghost btn-sm" }: { url: string; label?: string; className?: string }) {
  const [st, setSt] = useState<"idle" | "copied" | "manual">("idle");
  return (
    <span className="inline-flex max-w-full flex-col gap-2">
      <button
        type="button"
        className={className}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setSt("copied");
            setTimeout(() => setSt("idle"), 2000);
          } catch {
            setSt("manual");
          }
        }}
      >
        <IconLink className="h-4 w-4 text-muted" /> {st === "copied" ? "Link copied" : label}
      </button>
      {st === "manual" && (
        <input
          className="input max-w-full text-xs"
          readOnly
          value={url}
          aria-label="Team link: select and copy it"
          onFocus={(e) => e.currentTarget.select()}
          autoFocus
        />
      )}
    </span>
  );
}

/**
 * Link to this report's action plan with whatever access the current page has (owner ?t= or team ?s=), for places
 * that render without the token (the re-run's "What changed" section).
 */
export function PlanLink({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const t = sp.get("t");
    const s = sp.get("s");
    // Reading the URL after mount is the only way to get the token here (this renders inside a server component).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (t || s) setHref(`/p/${id}?${t ? `t=${encodeURIComponent(t)}` : `s=${encodeURIComponent(s!)}`}`);
  }, [id]);
  if (!href) return <span className={className}>{children}</span>;
  return (
    <a href={href} className={className}>
      {children}
    </a>
  );
}
