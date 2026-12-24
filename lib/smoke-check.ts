/**
 * Why a finished report is not safe to publish as real data (scripts/smoke.ts prints these). A report run outside
 * production silently fills missing engine keys with demo answers, and with no LLM key the competitors become the
 * fictional "Northwind, Globex…" placeholders; neither may ever be posted as a real result.
 */
export function publishProblems(r: {
  status?: string | null;
  demo?: boolean | null;
  competitors?: { domain?: string | null }[] | null;
  engines?: { engine: string; answers?: number | null; available?: boolean; noResultCount?: number | null }[] | null;
  expectedEngines?: string[];
}): string[] {
  const out: string[] = [];
  if (r.status !== "complete") out.push(`status is ${r.status ?? "unknown"}, not complete`);
  if (r.demo) out.push("demo=true: at least one engine used demo answers (missing key)");
  if ((r.competitors ?? []).some((c) => c.domain?.endsWith(".example"))) out.push("competitors are the fictional placeholders (no LLM key)");
  const engines = r.engines ?? [];
  // Google AI Overviews can legitimately show no overview for a question (noResult); an engine that errored can't.
  for (const e of engines) if (e.available === false || (!e.answers && !e.noResultCount)) out.push(`${e.engine} failed or returned no answers`);
  for (const id of r.expectedEngines ?? []) if (!engines.some((e) => e.engine === id)) out.push(`${id} did not run`);
  return out;
}
