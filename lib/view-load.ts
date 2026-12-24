import "server-only";
import type { schema } from "@/lib/db";
import type { ViewReport } from "@/lib/view";
import { withLegacyCoverage } from "@/lib/analysis/coverage";
import { cleanStoredReport } from "@/lib/analysis/stored-cleanup";
import { faqJsonLdOf } from "@/lib/pipeline/writer";

type Row = typeof schema.reports.$inferSelect;

export function toView(r: Row): ViewReport {
  // Reports stored before the Dec 2026 evidence fixes get the same cleanup at view time: vendor pages out of the
  // outreach list, only contradicted facts called wrong, clean quotes and copy. New reports pass through unchanged.
  const clean = cleanStoredReport({
    metrics: r.metrics as ViewReport["metrics"],
    fixes: (r.recommendations as ViewReport["fixes"]) ?? [],
    fixkit: (r.fixkit as ViewReport["fixkit"]) ?? null,
    summary: (r.summary as ViewReport["summary"]) ?? { headline: "", summary: "" },
    competitors: (r.competitors as ViewReport["competitors"]) ?? [],
    faqJsonLd: faqJsonLdOf,
    // Paid reports: "Start with:" names plan task #1, like the "Start here" block and the action plan.
    startWith: r.kind === "snapshot" || r.kind === "pro",
  });
  const { metrics, summary } = clean;
  return {
    id: r.id,
    kind: r.kind,
    domain: r.domain,
    demo: r.demo,
    score: r.score ?? 0,
    createdAt: r.createdAt,
    completedAt: r.completedAt,
    metrics,
    fixes: clean.fixes,
    fixkit: clean.fixkit,
    planState: (r.planState as Record<string, boolean> | null) ?? {},
    tech: (r.techAudit as ViewReport["tech"]) ?? [],
    // Reports written before engines without data were called out get the same deterministic sentence,
    // unless their summary already names one of those engines (it would contradict that text).
    summary: summary.summary && metrics?.engines ? { ...summary, summary: withLegacyCoverage(summary.summary, metrics.engines) } : summary,
    whiteLabel: (r.whiteLabel as ViewReport["whiteLabel"]) ?? null,
    competitors: (r.competitors as ViewReport["competitors"]) ?? [],
  };
}
