// Usage: [SOURCE=sample] node --conditions=react-server --import tsx scripts/smoke.ts <domain> [kind]
import { createReport, getReport } from "@/lib/reports";
import { runReport } from "@/lib/pipeline/runner";

async function main() {
  const domain = process.argv[2] ?? "acmecrm.io";
  const kind = (process.argv[3] ?? "pro") as "teaser" | "snapshot" | "pro";
  const r = await createReport({ kind, domain, email: "dev@example.com", source: process.env.SOURCE ?? "smoke" });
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
  process.exit(0);
}
main();
