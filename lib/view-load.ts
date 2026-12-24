import "server-only";
import type { schema } from "@/lib/db";
import type { ViewReport } from "@/lib/view";
import { withLegacyCoverage } from "@/lib/analysis/coverage";

type Row = typeof schema.reports.$inferSelect;

export function toView(r: Row): ViewReport {
  const metrics = r.metrics as ViewReport["metrics"];
  const summary = (r.summary as ViewReport["summary"]) ?? { headline: "", summary: "" };
  return {
    id: r.id,
    kind: r.kind,
    domain: r.domain,
    demo: r.demo,
    score: r.score ?? 0,
    createdAt: r.createdAt,
    completedAt: r.completedAt,
    metrics,
    fixes: (r.recommendations as ViewReport["fixes"]) ?? [],
    fixkit: (r.fixkit as ViewReport["fixkit"]) ?? null,
    planState: (r.planState as Record<string, boolean> | null) ?? {},
    tech: (r.techAudit as ViewReport["tech"]) ?? [],
    // Reports written before engines without data were called out get the same deterministic sentence,
    // unless their summary already names one of those engines (it would contradict that text).
    summary: summary.summary && metrics?.engines ? { ...summary, summary: withLegacyCoverage(summary.summary, metrics.engines) } : summary,
    whiteLabel: (r.whiteLabel as ViewReport["whiteLabel"]) ?? null,
    competitors: (r.competitors as ViewReport["competitors"]) ?? [],
  };
}
