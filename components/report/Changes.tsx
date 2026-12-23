import type { ViewReport } from "@/lib/view";
import { pct } from "@/lib/view";
import { engineLabel } from "./parts";

function Delta({ now, before, points = false, suffix = "" }: { now: number; before: number; points?: boolean; suffix?: string }) {
  // Difference of the rounded values, so "42% → 40%" always reads "-2".
  const d = points ? Math.round(now) - Math.round(before) : Math.round(now * 100) - Math.round(before * 100);
  const cls = d > 0 ? "text-emerald-700" : d < 0 ? "text-red-700" : "text-muted";
  return (
    <span className={`text-sm font-medium ${cls}`}>
      {d > 0 ? "▲ +" : d < 0 ? "▼ " : "± "}
      {d}
      {points ? "" : " pts"}
      {suffix}
    </span>
  );
}

/** "What changed" section for a re-run, compared with the original report. */
export function Changes({ now, before }: { now: ViewReport; before: ViewReport }) {
  const m = now.metrics;
  const b = before.metrics;
  const date = new Date(before.completedAt ?? before.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric" });
  const engines = Object.keys(m.engines).filter((e) => m.engines[e]?.answers && b.engines[e]?.answers);
  const prevBrand = new Map(b.brands.map((x) => [x.key, x]));
  const comparable = m.brands.filter((x) => prevBrand.has(x.key));
  // Top competitors plus you, wherever you rank.
  const brands = [...comparable.filter((x) => !x.isTarget).slice(0, 5), ...comparable.filter((x) => x.isTarget)].sort((x, y) => y.sov - x.sov);
  const prevWin = new Map(b.prompts.map((p) => [p.text, p.winnerIsTarget]));
  const nowWon = m.prompts.filter((p) => p.winnerIsTarget && prevWin.get(p.text) === false);
  const nowLost = m.prompts.filter((p) => !p.winnerIsTarget && prevWin.get(p.text) === true);
  const prevTech = new Map(before.tech.map((t) => [t.id, t.status]));
  const fixedTech = now.tech.filter((t) => t.status === "pass" && prevTech.get(t.id) === "fail");
  const doneTasks = Object.values(before.planState ?? {}).filter(Boolean).length;

  return (
    <section id="changes" className="scroll-mt-12 border-b border-line/70 py-14">
      <p className="eyebrow">Re-run</p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight">What changed since {date}</h2>
      <p className="mt-2 max-w-3xl text-sm text-muted">
        Same {m.prompts.length} buyer questions, same competitors, asked again on the same engines.
        {doneTasks ? ` You ticked off ${doneTasks} task${doneTasks === 1 ? "" : "s"} in your action plan since the first report.` : ""} AI answers vary from run to run, so treat
        small changes (a few points) as noise and look at the overall direction.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="AI Visibility Score" now={`${before.score} → ${now.score}`} delta={<Delta now={now.score} before={before.score} points />} />
        <Kpi label="Mentioned in" now={`${pct(b.overall.mentionRate)} → ${pct(m.overall.mentionRate)}`} delta={<Delta now={m.overall.mentionRate} before={b.overall.mentionRate} />} />
        <Kpi label="Share of voice" now={`${pct(b.overall.sov)} → ${pct(m.overall.sov)}`} delta={<Delta now={m.overall.sov} before={b.overall.sov} />} />
        <Kpi
          label="Questions won"
          now={`${b.overall.promptsWon} → ${m.overall.promptsWon}`}
          delta={<Delta now={m.overall.promptsWon} before={b.overall.promptsWon} points />}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div role="region" aria-label="Mentions by engine" tabIndex={0} className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="border-b border-line p-3 text-left text-sm font-medium">Mentions by engine</caption>
            <thead className="text-xs text-muted">
              <tr>
                <th className="p-3">Engine</th>
                <th className="p-3">Before</th>
                <th className="p-3">Now</th>
                <th className="p-3">Change</th>
              </tr>
            </thead>
            <tbody>
              {engines.map((e) => (
                <tr key={e} className="border-t border-line/60">
                  <td className="p-3">{engineLabel(e)}</td>
                  <td className="p-3">{pct(b.engines[e].mentionRate)}</td>
                  <td className="p-3">{pct(m.engines[e].mentionRate)}</td>
                  <td className="p-3">
                    <Delta now={m.engines[e].mentionRate} before={b.engines[e].mentionRate} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div role="region" aria-label="Share of voice, you vs competitors" tabIndex={0} className="card overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="border-b border-line p-3 text-left text-sm font-medium">Share of voice, you vs competitors</caption>
            <thead className="text-xs text-muted">
              <tr>
                <th className="p-3">Brand</th>
                <th className="p-3">Before</th>
                <th className="p-3">Now</th>
                <th className="p-3">Change</th>
              </tr>
            </thead>
            <tbody>
              {brands.map((x) => (
                <tr key={x.key} className={`border-t border-line/60 ${x.isTarget ? "bg-stone-50 font-semibold" : ""}`}>
                  <td className="p-3">
                    {x.name}
                    {x.isTarget ? " (you)" : ""}
                  </td>
                  <td className="p-3">{pct(prevBrand.get(x.key)!.sov)}</td>
                  <td className="p-3">{pct(x.sov)}</td>
                  <td className="p-3">
                    <Delta now={x.sov} before={prevBrand.get(x.key)!.sov} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(nowWon.length > 0 || nowLost.length > 0 || fixedTech.length > 0) && (
        <div className="mt-6 grid gap-6 lg:grid-cols-3">
          {nowWon.length > 0 && <List title="Questions you now win" items={nowWon.map((p) => p.text)} tone="good" />}
          {nowLost.length > 0 && <List title="Questions you no longer win" items={nowLost.map((p) => `${p.text} (now ${p.winner ?? "—"})`)} tone="bad" />}
          {fixedTech.length > 0 && <List title="Technical checks now passing" items={fixedTech.map((t) => t.label)} tone="good" />}
        </div>
      )}
    </section>
  );
}

function Kpi({ label, now, delta }: { label: string; now: string; delta: React.ReactNode }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold">{now}</p>
      <p className="mt-1">{delta}</p>
    </div>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone: "good" | "bad" }) {
  return (
    <div className="card p-5">
      <p className={`text-sm font-medium ${tone === "good" ? "text-emerald-800" : "text-red-800"}`}>{title}</p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
        {items.slice(0, 8).map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}
