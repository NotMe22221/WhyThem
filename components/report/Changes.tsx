import type { ViewReport } from "@/lib/view";
import { changesCopy, compareRuns, type Change } from "@/lib/compare";
import { gateReportPlan } from "@/lib/plan-free";
import { PlanLink } from "@/components/PlanChecklist";
import { engineLabel } from "./parts";
import { CopyButton } from "./CopyButton";

const pctOf = (c: { k: number; n: number }) => `${c.n ? Math.round((c.k / c.n) * 100) : 0}%`;

/** A clear change is coloured with an arrow; anything within run-to-run noise is grey, with no arrow. */
function Delta({ c }: { c: Change }) {
  if (!c.clear)
    return (
      <span className="text-sm text-muted">
        {c.points > 0 ? `+${c.points}` : c.points < 0 ? `−${-c.points}` : "0"} pt{Math.abs(c.points) === 1 ? "" : "s"} <span className="text-xs">± normal variation</span>
      </span>
    );
  const up = c.points > 0;
  return (
    <span className={`text-sm font-medium ${up ? "text-emerald-700" : "text-red-700"}`}>
      {up ? "▲ +" : "▼ "}
      {c.points} pts <span className="text-xs font-normal">(clear change)</span>
    </span>
  );
}

/**
 * "What changed" for a re-run, or "Since your Snapshot" for a Pro Report bought as a Snapshot upgrade (contract 4),
 * compared on like-for-like data only. Shared (?s=) viewers get the same verdict without the owner's own notes.
 */
export function Changes({ now, before, isOwner = false, shareUrl }: { now: ViewReport; before: ViewReport; isOwner?: boolean; shareUrl?: string }) {
  const c = compareRuns(before, now, engineLabel);
  const copy = changesCopy(before, now, c);
  const upgrade = copy.variant === "snapshot";
  const prevTech = new Map(before.tech.map((t) => [t.id, t.status]));
  const fixedTech = now.tech.filter((t) => t.status === "pass" && prevTech.get(t.id) === "fail");
  const beforeTasks = new Set(gateReportPlan(before).map((t) => t.id));
  // The owner's own progress note, and only on a re-run (an upgrade has no plan carried over).
  const doneBefore = isOwner && !upgrade ? Object.entries(before.planState ?? {}).filter(([k, v]) => v && beforeTasks.has(k)).length : 0;
  const open = gateReportPlan(now).filter((t) => !t.locked && !now.planState?.[t.id]).length;
  const scoreDiff = now.score - before.score;

  return (
    <section id="changes" className="scroll-mt-12 border-b border-line/70 py-14">
      <p className="eyebrow">{copy.eyebrow}</p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight">{copy.title}</h2>
      <p className="mt-3 max-w-3xl text-lg font-medium leading-snug text-balance">{c.verdict}</p>
      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">
        {copy.scope} AI answers vary from run to run, so a change only counts as clear when it&apos;s bigger than that noise (a 95% significance test).
        Smaller moves are shown in grey.
        {doneBefore ? ` You ticked off ${doneBefore} task${doneBefore === 1 ? "" : "s"} in your action plan before this re-run.` : ""}
      </p>
      {isOwner && shareUrl && c.overall.before.n > 0 && (
        <div className="no-print mt-4 flex flex-wrap items-center gap-3">
          <CopyButton text={copy.share(now.metrics.site.brandName, shareUrl)} label="Copy a summary to share" />
          <span className="text-xs text-muted">The verdict above and a read-only link to this report.</span>
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        <Kpi label="Answers that mention you" value={`${pctOf(c.overall.before)} → ${pctOf(c.overall.now)}`} sub={`${c.overall.before.k} of ${c.overall.before.n} → ${c.overall.now.k} of ${c.overall.now.n} answers`} delta={<Delta c={c.overall} />} />
        {c.ownCitations ? (
          <Kpi
            label="AI citations of your own site"
            value={`${pctOf(c.ownCitations.before)} → ${pctOf(c.ownCitations.now)}`}
            sub="Share of answers that link to your site"
            delta={<Delta c={c.ownCitations} />}
          />
        ) : null}
        <Kpi
          label="AI Visibility Score"
          value={`${before.score} → ${now.score}`}
          sub={
            upgrade
              ? "Each score covers all of its own report's questions and engines, so the two aren't like for like"
              : "Covers every question in each run, so it isn't tested for chance"
          }
          delta={<span className="text-sm text-muted">{scoreDiff > 0 ? `+${scoreDiff}` : scoreDiff === 0 ? "±0" : scoreDiff}</span>}
        />
      </div>

      {c.engines.length > 0 && (
        <ul aria-label="Answers that mention you, by engine" className="card mt-6 divide-y divide-line/60 sm:hidden">
          {c.engines.map((e) => {
            const d = c.perEngine[e];
            return (
              <li key={e} className="p-4 text-sm">
                <p className="font-medium">{engineLabel(e)}</p>
                <p className="mt-1 tabular-nums">
                  {pctOf(d.before)} → {pctOf(d.now)}{" "}
                  <span className="text-xs text-muted">
                    ({d.before.k}/{d.before.n} → {d.now.k}/{d.now.n})
                  </span>
                </p>
                <p className="mt-0.5">
                  <Delta c={d} />
                </p>
              </li>
            );
          })}
        </ul>
      )}
      {c.engines.length > 0 && (
        <div role="region" aria-label="Mentions by engine" tabIndex={0} className="card mt-6 hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[30rem] text-left text-sm">
            <caption className="border-b border-line p-3 text-left text-sm font-medium">Answers that mention you, by engine</caption>
            <thead className="text-xs text-muted">
              <tr>
                <th className="p-3">Engine</th>
                <th className="p-3">Before</th>
                <th className="p-3">Now</th>
                <th className="p-3">Change</th>
              </tr>
            </thead>
            <tbody>
              {c.engines.map((e) => {
                const d = c.perEngine[e];
                return (
                  <tr key={e} className="border-t border-line/60">
                    <td className="p-3">{engineLabel(e)}</td>
                    <td className="p-3 tabular-nums">
                      {pctOf(d.before)} <span className="text-xs text-muted">({d.before.k}/{d.before.n})</span>
                    </td>
                    <td className="p-3 tabular-nums">
                      {pctOf(d.now)} <span className="text-xs text-muted">({d.now.k}/{d.now.n})</span>
                    </td>
                    <td className="p-3">
                      <Delta c={d} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(c.more.length > 0 || c.less.length > 0 || fixedTech.length > 0) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          {c.more.length > 0 && <QList title="Questions where you're now mentioned more" items={c.more} tone="good" />}
          {c.less.length > 0 && <QList title="Questions where you're now mentioned less" items={c.less} tone="bad" />}
          {fixedTech.length > 0 && (
            <div className="card p-5">
              <p className="text-sm font-medium text-emerald-800">Technical checks now passing</p>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
                {fixedTech.map((t) => (
                  <li key={t.id}>{t.label}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {open > 0 && (
        <p className="mt-6 text-sm">
          <span className="font-medium">
            Still open: {open} task{open === 1 ? "" : "s"}.
          </span>{" "}
          <PlanLink id={now.id} className="text-muted underline decoration-line-strong underline-offset-4 hover:text-foreground">
            Open the action plan
          </PlanLink>
        </p>
      )}
    </section>
  );
}

function Kpi({ label, value, sub, delta }: { label: string; value: string; sub: string; delta: React.ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1">{delta}</p>
      <p className="mt-1 text-xs text-muted">{sub}</p>
    </div>
  );
}

function QList({ title, items, tone }: { title: string; items: (Change & { text: string })[]; tone: "good" | "bad" }) {
  return (
    <div className="card min-w-0 p-5">
      {/* Colour only marks clear changes: a list of noise-level moves stays grey. */}
      <p className="text-sm font-medium">{title}</p>
      <ul className="mt-3 space-y-2.5 text-sm">
        {items.slice(0, 8).map((q) => (
          <li key={q.text} className="[overflow-wrap:anywhere]">
            {q.text}
            <span className="mt-0.5 block text-xs text-muted">
              {q.before.k} of {q.before.n} → {q.now.k} of {q.now.n} answers ·{" "}
              {q.clear ? <span className={`font-medium ${tone === "good" ? "text-emerald-700" : "text-red-700"}`}>clear change</span> : "± small, may be noise"}
            </span>
          </li>
        ))}
      </ul>
      {items.length > 8 && <p className="mt-2 text-xs text-muted">and {items.length - 8} more</p>}
    </div>
  );
}
