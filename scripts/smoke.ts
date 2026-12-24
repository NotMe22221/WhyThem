// Usage: [SOURCE=sample] [EMAIL=you@yourdomain.com] node --conditions=react-server --import tsx scripts/smoke.ts <domain> [kind]
// With NODE_ENV=production a missing engine key fails that engine instead of filling it with demo answers.
// Exits with code 2 (and says why) if the result is not safe to publish as real data.
import { createReport, getReport } from "@/lib/reports";
import { runReport } from "@/lib/pipeline/runner";
import { PRESETS } from "@/lib/pipeline/presets";
import { publishProblems } from "@/lib/smoke-check";

async function main() {
  const domain = process.argv[2] ?? "acmecrm.io";
  const kind = (process.argv[3] ?? "pro") as "teaser" | "snapshot" | "pro";
  const r = await createReport({ kind, domain, email: process.env.EMAIL || null, source: process.env.SOURCE ?? "smoke" });
  const t0 = Date.now();
  await runReport(r.id);
  const done = await getReport(r.id);
  const m = done?.metrics as any;
  console.log(JSON.stringify({
    status: done?.status, error: done?.error, demo: done?.demo, score: done?.score, grade: m?.grade,
    secs: (Date.now() - t0) / 1000, cost: done?.costUsd,
    headline: (done?.summary as any)?.headline,
    engines: Object.values(m?.engines ?? {}).map((e: any) => [e.engine, e.answers, Math.round(e.mentionRate * 100) + "%"]),
    brands: m?.brands?.slice(0, 5).map((b: any) => [b.name, Math.round(b.sov * 100) + "%", b.promptsWon]),
    outreach: m?.outreach?.length, fixes: (done?.recommendations as any[])?.map((f) => f.id),
    sourceShare: m?.sources?.share, prompts: m?.prompts?.length,
    url: `/r/${r.id}?t=${r.accessToken}`,
  }, null, 2));
  const problems = publishProblems({
    status: done?.status, demo: done?.demo, competitors: done?.competitors as { domain?: string }[] | null,
    engines: Object.values(m?.engines ?? {}) as { engine: string; answers: number; available: boolean; noResultCount: number }[],
    expectedEngines: Object.keys(PRESETS[kind].runs),
  });
  if (problems.length) {
    console.error(`\nNOT SAFE TO PUBLISH:\n- ${problems.join("\n- ")}`);
    process.exit(2);
  }
  console.error("\nOK to publish: real engines only, no demo data.");
  process.exit(0);
}
main();
