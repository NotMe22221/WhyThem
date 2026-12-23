import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";

export function engineLabel(e: string) {
  return ENGINE_LABELS[e as EngineId]?.label ?? e;
}
export function engineShort(e: string) {
  return ENGINE_LABELS[e as EngineId]?.short ?? e;
}

export function ScoreDial({ score, grade, size = 168 }: { score: number; grade: string; size?: number }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const color = score >= 60 ? "#0f766e" : score >= 35 ? "#b45309" : "#b91c1c";
  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`AI Visibility Score ${score} out of 100`}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#eee9e2" strokeWidth="8" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 50 50)" />
        <text x="50" y="53" textAnchor="middle" fontSize="26" fontWeight="600" fill="#14161a">{score}</text>
        <text x="50" y="67" textAnchor="middle" fontSize="7" fill="#5b616b">out of 100</text>
      </svg>
      <p className="mt-1 text-sm font-medium" style={{ color }}>{grade}</p>
    </div>
  );
}

export function Light({ rate }: { rate: number }) {
  const c = rate >= 0.5 ? "bg-emerald-500" : rate >= 0.2 ? "bg-amber-500" : "bg-red-500";
  return <span className={`inline-block h-2.5 w-2.5 rounded-full ${c}`} />;
}

export function Bar({ value, max = 1, highlight = false }: { value: number; max?: number; highlight?: boolean }) {
  const w = max > 0 ? Math.max(2, (value / max) * 100) : 0;
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100">
      <div className={`h-full rounded-full ${highlight ? "bg-brand" : "bg-stone-400"}`} style={{ width: `${w}%` }} />
    </div>
  );
}

export function Section({ n, title, intro, children, id }: { n: number | string; title: string; intro?: React.ReactNode; children: React.ReactNode; id: string }) {
  return (
    <section id={id} className="scroll-mt-12 border-t border-line py-12 sm:py-14">
      <p className="font-mono text-xs text-muted">{String(n).padStart(2, "0")}</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight">{title}</h2>
      {intro && <div className="mt-2 max-w-3xl text-sm leading-relaxed text-muted">{intro}</div>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

export function Cell({ k, n }: { k: number; n: number }) {
  if (n === 0) return <span className="text-xs text-muted">—</span>;
  const ratio = k / n;
  const bg = ratio === 0 ? "#f5f2ee" : ratio < 0.34 ? "#fde7c7" : ratio < 0.67 ? "#bfe3d6" : "#5fb59c";
  return (
    <span className="inline-flex h-7 min-w-12 items-center justify-center rounded-md px-2 font-mono text-xs" style={{ background: bg }}>
      {k}/{n}
    </span>
  );
}

/** Horizontally scrollable table wrapper: keyboard-focusable, named for screen readers, with a swipe hint on phones. */
export function TableRegion({ label, children, className = "", hint = true }: { label: string; children: React.ReactNode; className?: string; hint?: boolean }) {
  return (
    <div className={className}>
      <div role="region" aria-label={label} tabIndex={0} className="card overflow-x-auto overscroll-x-contain">
        {children}
      </div>
      {hint && (
        <p aria-hidden className="mt-2 text-xs text-muted sm:hidden">
          Swipe the table sideways to see every column.
        </p>
      )}
    </div>
  );
}
