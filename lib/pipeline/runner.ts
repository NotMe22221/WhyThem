import "server-only";
import { and, eq, isNull, lt, or, sql, inArray } from "drizzle-orm";
import { revalidateTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { appUrl, env, isProd } from "@/lib/env";
import { analyzeSite, discoverCompetitors, type Competitor, type SiteAnalysis } from "./site";
import { fillPrompts, generatePrompts, templatePrompts, type GeneratedPrompt } from "./prompts";
import { extractBatch, type Extraction } from "./extract";
import { runPool, shouldStoreRun } from "./pool";
import { FIXKIT_MAX_RETRIES, fixkitRetryDue, PRESETS, runningMessage, WEB_ANSWER_MAX_PROMPTS, type ReportKind } from "./presets";
import { factAudit, writeFixKit, writeSummary, type FactError, type SitePageText, type UnconfirmedClaim } from "./writer";
import { resolveEngine } from "@/lib/engines/adapters";
import type { EngineId } from "@/lib/engines/types";
import { findBrands, slugKey, type TrackedBrand } from "@/lib/analysis/matcher";
import { computeMetrics, type ExtractedAnswer } from "@/lib/analysis/scoring";
import { buildFixes, competitorPages, outreachTargets, pageRole, vendorBrands, type OutreachTarget } from "@/lib/analysis/recommendations";
import { cleanQuote } from "@/lib/analysis/copy-guard";
import { classifySource, isListStyle, vendorBrand } from "@/lib/domains";
import * as cdev from "@/lib/contextdev";
import { logCost } from "@/lib/costs";
import { sendAdminAlert, sendReportReady } from "@/lib/email";
import type { ReportProgress } from "@/lib/db/schema";
import type { StoredMetrics } from "@/lib/view";

type Report = typeof schema.reports.$inferSelect;
/**
 * Each invocation works for at most RUN_BUDGET_MS, then saves, releases its lock and hands over to a fresh
 * request. Keeps every chunk inside Vercel's function time limit (300s on Hobby) so a long Pro report never
 * gets killed mid-flight and stuck behind a lock.
 */
// New work stops at the budget; calls already in flight may take up to ~150s more (DataForSEO timeout).
const RUN_BUDGET_MS = Number(process.env.RUN_BUDGET_MS ?? 120_000);
// Covers budget + in-flight calls + the writing steps, so the lock never expires under a live run.
const LOCK_MS = RUN_BUDGET_MS + 6 * 60_000;
class TimeUp extends Error {
  constructor() {
    super("time budget reached");
  }
}

async function progress(reportId: string, status: string, msg?: string, done?: number, total?: number) {
  const db = await getDb();
  const [r] = await db.select({ progress: schema.reports.progress, status: schema.reports.status }).from(schema.reports).where(eq(schema.reports.id, reportId));
  // Drafts (pre-payment previews) keep their status so they can never be resumed/run unpaid.
  const keep = r?.status === "draft" || r?.status === "awaiting_payment";
  const p: ReportProgress = r?.progress ?? { step: status, done: 0, total: 0, messages: [] };
  p.step = status;
  if (done != null) p.done = done;
  if (total != null) p.total = total;
  if (msg) p.messages = [...p.messages, { at: new Date().toISOString(), text: msg }].slice(-30);
  await db.update(schema.reports).set({ ...(keep ? {} : { status }), progress: p }).where(eq(schema.reports.id, reportId));
}

/** Acquire a run lock (idempotent: concurrent triggers don't double-run). */
async function lock(reportId: string): Promise<Report | null> {
  const db = await getDb();
  const now = new Date();
  const rows = await db
    .update(schema.reports)
    .set({ lockedUntil: new Date(now.getTime() + LOCK_MS), attempts: sql`${schema.reports.attempts} + 1`, startedAt: sql`coalesce(${schema.reports.startedAt}, now())` })
    .where(
      and(
        eq(schema.reports.id, reportId),
        or(isNull(schema.reports.lockedUntil), lt(schema.reports.lockedUntil, now)),
        sql`${schema.reports.status} not in ('complete','draft','awaiting_payment')`,
      ),
    )
    .returning();
  return rows[0] ?? null;
}

export async function runReport(reportId: string): Promise<void> {
  const report = await lock(reportId);
  if (!report) return;
  const db = await getDb();
  const deadline = Date.now() + RUN_BUDGET_MS;
  try {
    await execute(report, deadline);
  } catch (e) {
    if (e instanceof TimeUp) {
      // Not a failure: release the lock, give back the attempt, and continue in a new request.
      await db
        .update(schema.reports)
        .set({ lockedUntil: null, attempts: sql`greatest(${schema.reports.attempts} - 1, 0)` })
        .where(eq(schema.reports.id, reportId));
      await continueInNewRequest(report);
      return;
    }
    console.error("[runner] failed", reportId, e);
    const message = e instanceof Error ? e.message : String(e);
    const terminal = report.attempts >= 3;
    await db
      .update(schema.reports)
      .set({ status: terminal ? "failed" : "queued", error: message.slice(0, 1000), lockedUntil: null })
      .where(eq(schema.reports.id, reportId));
    // A paid report that gives up must reach a human: the customer is told we know about it.
    if (terminal && report.orderId) {
      await sendAdminAlert(
        `PAID report failed: ${report.domain}`,
        `A paid ${report.kind} report for ${report.domain} failed after ${report.attempts} attempts.\n\nError: ${message.slice(0, 500)}\n\nCustomer: ${report.email ?? "unknown"}\nRe-run or refund it. Admin: ${appUrl}/admin`,
      ).catch((err) => console.error("[runner alert]", err));
    }
  }
}

/** Email the owner once per report when an engine failed on most of its questions (e.g. provider out of credit). */
async function alertOnEngineFailures(report: Report, totalJobs: number) {
  if (!totalJobs) return;
  const db = await getDb();
  const runs = await db
    .select({ engine: schema.engineRuns.engine, ok: schema.engineRuns.ok, noResult: schema.engineRuns.noResult, error: schema.engineRuns.error })
    .from(schema.engineRuns)
    .where(eq(schema.engineRuns.reportId, report.id));
  const byEngine = new Map<string, { total: number; failed: number; error?: string }>();
  for (const r of runs) {
    const e = byEngine.get(r.engine) ?? { total: 0, failed: 0 };
    e.total++;
    if (!r.ok && !r.noResult) {
      e.failed++;
      e.error ??= r.error ?? undefined;
    }
    byEngine.set(r.engine, e);
  }
  const bad = [...byEngine.entries()].filter(([, e]) => e.total >= 3 && e.failed / e.total >= 0.5);
  if (!bad.length) return;
  const [already] = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(and(eq(schema.events.name, "engine_alert"), eq(schema.events.reportId, report.id)))
    .limit(1);
  if (already) return;
  await db.insert(schema.events).values({ name: "engine_alert", reportId: report.id, props: { engines: bad.map(([k]) => k) } });
  const lines = bad.map(([k, e]) => `- ${k}: ${e.failed} of ${e.total} calls failed. Error: ${e.error ?? "unknown"}`).join("\n");
  await sendAdminAlert(
    `${bad.map(([k]) => k).join(", ")} failing (${report.kind} report for ${report.domain})`,
    `An AI engine failed on most questions in a ${report.kind}${report.orderId ? " (PAID)" : ""} report for ${report.domain}.\n\n${lines}\n\nCommon causes: provider balance used up (DataForSEO / Perplexity / OpenAI / Anthropic), an expired or wrong API key, or a provider outage.\nCheck /admin -> Engine health and Recent engine errors. Paid customers can use their free re-run once it's fixed.`,
  ).catch((e) => console.error("[alert]", e));
}

/** Hand over to a fresh invocation (best effort; the progress page and the 15-minute schedule also resume runs). */
async function continueInNewRequest(report: Report) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    await fetch(`${appUrl}/api/report/${report.id}?t=${encodeURIComponent(report.accessToken)}`, { cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
  } catch (e) {
    console.warn("[runner] continuation ping failed; the schedule will resume it", e);
  }
}

export async function prepare(report: Report) {
  const db = await getDb();
  const kind = report.kind as ReportKind;
  const preset = PRESETS[kind];
  const reportId = report.id;

  /* ---- Step 1: site analysis (cached per brand for 14 days) ---- */
  let site: SiteAnalysis;
  const [brandRow] = await db.select().from(schema.brands).where(eq(schema.brands.domain, report.domain));
  const fresh = brandRow?.siteAnalysis && Date.now() - new Date(brandRow.updatedAt).getTime() < 14 * 864e5;
  // A re-run must re-read the site: that's where the customer made their fixes. Once this re-run (or any
  // later run for the domain) has re-read it, later chunks of the same re-run reuse that fresh analysis.
  const forceFresh = report.source === "rerun" && !(brandRow && new Date(brandRow.updatedAt).getTime() >= new Date(report.createdAt).getTime());
  if (fresh && !forceFresh && (!preset.deepSite || (brandRow.siteAnalysis as { deep?: boolean }).deep)) {
    site = brandRow.siteAnalysis as SiteAnalysis;
    await progress(reportId, "site_analysis", `Using recent analysis of ${report.domain}`);
  } else {
    await progress(reportId, "site_analysis", `Reading ${report.domain}…`);
    site = await analyzeSite(report.domain, { reportId, deep: preset.deepSite });
    const values = { domain: report.domain, name: site.brandName, profile: site.profile, siteAnalysis: { ...site, deep: preset.deepSite }, updatedAt: new Date() };
    await db.insert(schema.brands).values(values).onConflictDoUpdate({ target: schema.brands.domain, set: values });
  }
  const [brand] = await db.select().from(schema.brands).where(eq(schema.brands.domain, report.domain));
  await progress(reportId, "site_analysis", `Category: ${site.profile.category}`);

  /* ---- Step 2: competitors ---- */
  let competitors = (report.competitors as Competitor[] | null) ?? null;
  if (!competitors || competitors.length === 0) {
    competitors = await discoverCompetitors(site, { reportId, limit: preset.competitorLimit, deep: preset.deepSite });
    if (competitors.length === 0) {
      // last-resort: LLM-free fallback so the run can proceed
      competitors = site.profile.competitorGuesses.slice(0, 5).map((c) => ({ key: slugKey(c.name), name: c.name, domain: c.domain ?? `${slugKey(c.name)}.com` }));
    }
    if (competitors.length === 0 && env.DEMO_MODE !== "off") {
      // Demo mode with no keys: clearly fictional placeholder competitors.
      competitors = ["Northwind", "Globex", "Initech", "Umbrella Co", "Hooli", "Vandelay"].map((n) => ({
        key: slugKey(n),
        name: n,
        domain: `${slugKey(n).replace(/-/g, "")}.example`,
      }));
    }
  }
  await db.update(schema.reports).set({ competitors, brandId: brand?.id, techAudit: site.tech }).where(eq(schema.reports.id, reportId));
  await progress(reportId, "site_analysis", `Competitors: ${competitors.slice(0, 6).map((c) => c.name).join(", ")}`);

  /* ---- Step 3: prompts ---- */
  let prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, reportId)).orderBy(schema.prompts.position);
  if (prompts.length === 0) {
    await progress(reportId, "prompting", "Writing the questions your buyers ask AI…");
    // Category leaderboard: neutral questions about the category the admin named.
    const [lb] = kind === "leaderboard" ? await db.select().from(schema.leaderboards).where(eq(schema.leaderboards.reportId, reportId)) : [];
    const profile = lb ? { ...site.profile, category: lb.category } : site.profile;
    const gen: GeneratedPrompt[] = await generatePrompts(profile, competitors, preset.promptCount, reportId, { neutral: kind === "leaderboard" });
    await db.insert(schema.prompts).values(gen.map((p, i) => ({ reportId, text: p.text, intent: p.intent, position: i })));
    prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, reportId)).orderBy(schema.prompts.position);
  } else if (kind !== "leaderboard" && prompts.length < preset.promptCount) {
    // Fewer questions than the tier promises (switched from Snapshot to Pro after drafting, questions deleted while
    // editing, an older run's deduped set): top up to the full count, keeping theirs as they are.
    await progress(reportId, "prompting", kind === "pro" ? "Adding the extra Pro questions…" : "Adding the remaining questions…");
    const gen: GeneratedPrompt[] = await generatePrompts(site.profile, competitors, preset.promptCount, reportId, { neutral: false });
    const pool = [...gen, ...templatePrompts(site.profile, competitors, preset.promptCount * 2)];
    const extra = fillPrompts<{ text: string; intent: string }>(prompts, pool, preset.promptCount).slice(prompts.length);
    if (extra.length) await db.insert(schema.prompts).values(extra.map((p, i) => ({ reportId, text: p.text, intent: p.intent, position: prompts.length + i })));
    prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, reportId)).orderBy(schema.prompts.position);
  }
  return { site, competitors, prompts, brand };
}

async function execute(report: Report, deadline: number) {
  const db = await getDb();
  const kind = report.kind as ReportKind;
  const preset = PRESETS[kind];
  const reportId = report.id;
  const prep = await prepare(report);
  const site = prep.site;
  let competitors = prep.competitors;
  const prompts = prep.prompts;

  /* ---- Step 4: engine fan-out ---- */
  const target: TrackedBrand = { key: "target", name: site.brandName, domain: report.domain, aliases: site.profile.aliases, isTarget: true };
  const demoContext = { target: { name: site.brandName, domain: report.domain }, competitors: competitors.map((c) => ({ name: c.name, domain: c.domain })) };
  const engines = Object.keys(preset.runs) as EngineId[];
  const resolved = engines.map((e) => ({ e, r: resolveEngine(e) })).filter((x) => x.r);
  const anyDemo = resolved.some((x) => x.r!.demo);
  // Paid reports and agency credit reports (paid for through a pack, so no orderId) never get demo data.
  if (anyDemo && isProd && (report.orderId || report.agencyId) && env.DEMO_MODE !== "force") {
    throw new Error("Engine keys missing in production — refusing to deliver demo data for a paid report.");
  }
  if (anyDemo) await db.update(schema.reports).set({ demo: true }).where(eq(schema.reports.id, reportId));

  const recPromptIds = new Set(prompts.filter((p) => p.intent === "recommendation").slice(0, WEB_ANSWER_MAX_PROMPTS).map((p) => p.id));
  type Job = { promptId: string; text: string; engine: EngineId; run: number };
  const jobs: Job[] = [];
  for (const { e } of resolved) {
    for (const p of prompts) {
      if (e === "web_answer" && !recPromptIds.has(p.id)) continue;
      for (let run = 1; run <= (preset.runs[e] ?? 1); run++) jobs.push({ promptId: p.id, text: p.text, engine: e, run });
    }
  }
  const existing = await db
    .select({ promptId: schema.engineRuns.promptId, engine: schema.engineRuns.engine, run: schema.engineRuns.run })
    .from(schema.engineRuns)
    .where(eq(schema.engineRuns.reportId, reportId));
  const doneKeys = new Set(existing.map((x) => `${x.promptId}|${x.engine}|${x.run}`));
  const todo = jobs.filter((j) => !doneKeys.has(`${j.promptId}|${j.engine}|${j.run}`));
  let done = jobs.length - todo.length;
  // Questions, engines and answers are different numbers: never call the 318 answers "questions".
  await progress(reportId, "running_engines", runningMessage(prompts.length, resolved.length, jobs.length), done, jobs.length);

  // Start from everything this report has already spent (earlier chunks, site analysis, LLM calls):
  // reports.costUsd is only written at completion, so it would reset the guard every chunk.
  let spent = await reportCost(reportId);
  const budgetCap = preset.budgetUsd * 2;
  const engineByKey = new Map(resolved.map((x) => [x.e, x.r!]));
  let didWork = false; // every chunk makes progress, however small the budget
  // runPool stops every worker once one throws and waits for the calls already in flight before
  // rethrowing, so the lock is released only when no paid call is still running (a resumed chunk
  // can never repeat calls that are still in flight).
  const runJob = async (j: Job, state: { aborted: boolean }) => {
    didWork = true;
    if (spent > budgetCap) throw new Error(`Budget exceeded ($${spent.toFixed(2)})`);
    const eng = engineByKey.get(j.engine)!;
    const opts = { reportId, demoContext, seed: `${reportId}|${j.run}`, countryCode: "US", locationCode: 2840, languageCode: "en" };
    let res = await eng.adapter.run(j.text, opts);
    // Transient failures (timeouts, empty answers, 5xx after HTTP retries): try the question again, twice at most.
    for (let attempt = 1; attempt <= 2 && !res.ok && !res.noResult && !state.aborted && spent <= budgetCap; attempt++) {
      spent += res.costUsd;
      if (res.costUsd > 0 && j.engine !== "web_answer") {
        await logCost({ reportId, provider: providerOf(res.via ?? eng.adapter.id, res.model), operation: `engine_${res.via ?? eng.adapter.id}_retry`, costUsd: res.costUsd });
      }
      console.warn(`[engine] ${eng.adapter.id} failed (${res.error ?? "unknown"}), retry ${attempt}`);
      await new Promise((r) => setTimeout(r, 1500 * attempt));
      res = await eng.adapter.run(j.text, opts);
    }
    spent += res.costUsd;
    if (res.costUsd > 0 && j.engine !== "web_answer") {
      await logCost({ reportId, provider: providerOf(res.via ?? eng.adapter.id, res.model), operation: `engine_${res.via ?? eng.adapter.id}`, costUsd: res.costUsd });
    }
    // Another worker threw and this failure skipped its retries: don't record it as done (cost is
    // logged above), so the resumed attempt asks the question again.
    if (!shouldStoreRun(res, state.aborted)) return;
    await db
      .insert(schema.engineRuns)
      .values({
        reportId,
        promptId: j.promptId,
        engine: j.engine,
        run: j.run,
        ok: res.ok,
        noResult: !!res.noResult,
        answerText: res.answerText.slice(0, 20000),
        citations: res.citations.slice(0, 40),
        model: res.model,
        collectedVia: eng.demo ? "demo" : res.via && res.via !== j.engine ? `fallback:${res.via}` : eng.adapter.id !== j.engine ? `fallback:${eng.adapter.id}` : res.collectedVia,
        latencyMs: res.latencyMs,
        costUsd: res.costUsd.toFixed(6),
        error: res.error?.slice(0, 500),
      })
      .onConflictDoNothing();
    done++;
    if (done % 5 === 0 || done === jobs.length) {
      await progress(reportId, "running_engines", undefined, done, jobs.length);
    }
  };
  const started = await runPool(todo, 24, (first) => first || Date.now() < deadline, runJob);
  if (started < todo.length) throw new TimeUp();
  await alertOnEngineFailures(report, jobs.length);
  await progress(reportId, "extracting", "Reading every answer for brands, quotes and sources…");

  /* ---- Step 5: extraction ---- */
  let runs = await db.select().from(schema.engineRuns).where(eq(schema.engineRuns.reportId, reportId));
  const tracked: TrackedBrand[] = [target, ...competitors.map((c) => ({ key: c.key, name: c.name, domain: c.domain }))];
  const pending = runs.filter((r) => r.ok && !r.noResult && !r.extraction && r.answerText);
  const useLlm = preset.llmExtraction && !anyDemo;
  for (let i = 0; i < pending.length; i += 5) {
    if (i > 0 && Date.now() > deadline) throw new TimeUp(); // extraction is saved per batch, so the next chunk resumes here
    didWork = true;
    const batch = pending.slice(i, i + 5);
    const ex = await extractBatch(
      batch.map((r) => ({ id: r.id, text: r.answerText ?? "" })),
      tracked,
      target,
      reportId,
      useLlm,
    );
    await Promise.all(batch.map((r) => db.update(schema.engineRuns).set({ extraction: ex[r.id] }).where(eq(schema.engineRuns.id, r.id))));
  }
  runs = await db.select().from(schema.engineRuns).where(eq(schema.engineRuns.reportId, reportId));

  // Discovered competitors: unknown brands appearing in ≥10% of valid answers.
  const valid = runs.filter((r) => r.ok && !r.noResult);
  const unk = new Map<string, number>();
  for (const r of valid) for (const n of new Set((r.extraction as Extraction | null)?.unknownBrands ?? [])) unk.set(n, (unk.get(n) ?? 0) + 1);
  const known = new Set(tracked.map((t) => t.key));
  const discovered = [...unk.entries()]
    // Leaderboards need the whole field: lower bar, more brands.
    .filter(([n, c]) => c / Math.max(1, valid.length) >= (kind === "leaderboard" ? 0.05 : 0.1) && !known.has(slugKey(n)) && n.toLowerCase() !== site.brandName.toLowerCase())
    .sort((a, b) => b[1] - a[1])
    .slice(0, kind === "leaderboard" ? 12 : 4)
    .map(([name]) => ({ key: slugKey(name), name, domain: `${slugKey(name).replace(/-/g, "")}.com`, discovered: true }) as Competitor);
  if (discovered.length) {
    competitors = [...competitors, ...discovered];
    tracked.push(...discovered.map((c) => ({ key: c.key, name: c.name, domain: c.domain })));
    await db.update(schema.reports).set({ competitors }).where(eq(schema.reports.id, reportId));
  }

  /* ---- Step 6: metrics ---- */
  await progress(reportId, "scoring", "Scoring visibility and mapping sources…");
  const compDomains = competitors.map((c) => c.domain);
  const vendorList = competitors.map((c) => ({ name: c.name, domain: c.domain, key: c.key }));
  // A competitor's own homepage or product page ("Visit Softr", "FlutterFlow website") counts as a competitor site in
  // the source mix, even when the domain was only guessed for a discovered brand. Their own "best of" lists stay lists.
  // Known brands only: an untracked site whose title merely names itself ("Indie Hackers | …") is not a competitor.
  const citationType = (c: { url: string; title?: string; domain: string }) => {
    const t = classifySource(c.url, c.title, report.domain, compDomains);
    return (t === "other" || t === "listicle") && !isListStyle(c) && vendorBrand({ ...c, type: t }, vendorList, { knownOnly: true }) ? "competitor" : t;
  };
  const answers: ExtractedAnswer[] = runs.map((r) => {
    const ex = (r.extraction as Extraction | null) ?? null;
    // Re-run deterministic presence with the final brand set (covers discovered brands).
    const order = r.answerText ? findBrands(r.answerText, tracked).map((h) => h.key) : [];
    const cits = ((r.citations as { url: string; title?: string; domain: string }[] | null) ?? []).map((c) => ({
      ...c,
      type: citationType(c),
    }));
    return {
      engine: r.engine,
      promptId: r.promptId,
      run: r.run,
      ok: r.ok,
      noResult: r.noResult,
      brandsInOrder: order,
      recommended: (ex?.recommended ?? []).filter((k) => order.includes(k)),
      sentiment: ex?.sentiment ?? {},
      quotes: ex?.quotes ?? {},
      targetCited: cits.some((c) => c.domain === report.domain),
      citations: cits,
    };
  });
  const metrics = computeMetrics(
    answers,
    resolved.map((x) => x.e),
    tracked.map((t) => ({ key: t.key, name: t.name, domain: t.domain, isTarget: t.isTarget })),
    site.techScore,
  );

  // The writing steps below take a minute or two: if this chunk is already past its budget, start them fresh.
  if (didWork && Date.now() > deadline) throw new TimeUp();

  /* ---- Step 7: outreach targets (scrape top cited pages, see who they mention) ---- */
  const pageMentions: Record<string, string[]> = {};
  const brandsForPages = vendorBrands(metrics);
  // Competitors' own pages are studied, never pitched: don't spend scrapes on them.
  const candidates = metrics.sources.topUrls.filter((u) => u.type !== "own" && pageRole(u, brandsForPages).role !== "competitor").slice(0, preset.outreachScrapes);
  if (candidates.length) {
    await progress(reportId, "recommending", `Checking the ${candidates.length} most-cited pages…`);
    await Promise.all(
      candidates.map(async (u) => {
        const page = await cdev.scrape(u.url, { reportId });
        if (page?.markdown) pageMentions[u.url] = findBrands(page.markdown, tracked).map((h) => h.key);
      }),
    );
  }
  // Pages we didn't scrape: use the answers that cited them to infer which brands they support.
  for (const u of metrics.sources.topUrls) {
    if (pageMentions[u.url]) continue;
    const citing = answers.filter((a) => a.citations.some((c) => c.url.replace(/[#?].*$/, "") === u.url));
    // A page "supports" the target when most answers citing it also mention the target.
    const withTarget = citing.filter((a) => a.brandsInOrder.includes("target")).length;
    const others = [...new Set(citing.flatMap((a) => a.brandsInOrder.filter((k) => k !== "target")))];
    pageMentions[u.url] = withTarget / Math.max(1, citing.length) >= 0.5 ? ["target", ...others] : others;
  }
  const outreach = outreachTargets(metrics, pageMentions, "target", brandsForPages);
  const rivalPages = competitorPages(metrics.sources.topUrls, brandsForPages);

  /* ---- Step 8: quotes, facts, fixes, kit, summary ---- */
  const promptText = new Map(prompts.map((p) => [p.id, p.text]));
  const quotes = collectQuotes(answers, promptText, metrics.brands.filter((b) => !b.isTarget)[0]?.key);
  let factErrors: FactError[] = [];
  let unconfirmedClaims: UnconfirmedClaim[] = [];
  if (preset.factAudit && !anyDemo) {
    const claimsByEngine: Record<string, string[]> = {};
    for (const r of runs) {
      const claims = (r.extraction as Extraction | null)?.targetClaims ?? [];
      if (claims.length) (claimsByEngine[r.engine] ??= []).push(...claims);
    }
    if (Object.keys(claimsByEngine).length) {
      const audit = await factAudit(site.profile, claimsByEngine, reportId, await sitePageTexts(site, reportId));
      factErrors = audit.errors;
      unconfirmedClaims = audit.unconfirmed;
    }
  }
  const brandedIds = new Set(prompts.filter((p) => p.intent === "branded").map((p) => p.id));
  const brandedSents = answers.filter((a) => brandedIds.has(a.promptId)).map((a) => a.sentiment["target"]).filter((s): s is number => typeof s === "number");
  const fixes = buildFixes({
    metrics,
    site,
    brandName: site.brandName,
    topCompetitor: metrics.brands.find((b) => !b.isTarget)?.name,
    outreach,
    factErrors: factErrors.length,
    branded: { sentiment: brandedSents.length ? brandedSents.reduce((a, b) => a + b, 0) / brandedSents.length : null },
  });

  let fixkit = null;
  let fixkitPending = false;
  if (preset.fixkit) {
    await progress(reportId, "recommending", "Drafting your fix kit…");
    const missed = prompts.filter((p) => metrics.promptWinners[p.id] !== "target" && p.intent !== "branded").map((p) => p.text);
    fixkit = await writeFixKit({
      profile: site.profile,
      domain: report.domain,
      topCompetitors: metrics.brands.filter((b) => !b.isTarget).slice(0, 3).map((b) => b.name),
      missedPrompts: missed,
      outreach,
      factErrors,
      reportId,
    });
    // Never deferred to the re-run: the resume schedule retries it from the stored data (retryPendingFixKits).
    fixkitPending = !fixkit;
  }
  const summary = await writeSummary(site.brandName, metrics, fixes, outreach.length, factErrors.length, reportId);

  /* ---- Step 9: per-prompt table ---- */
  const promptRows = prompts.map((p) => {
    const perEngine: Record<string, { mentioned: number; total: number; noResult: number }> = {};
    for (const a of answers.filter((x) => x.promptId === p.id)) {
      const pe = (perEngine[a.engine] ??= { mentioned: 0, total: 0, noResult: 0 });
      if (a.noResult) pe.noResult++;
      else if (a.ok) {
        pe.total++;
        if (a.brandsInOrder.includes("target")) pe.mentioned++;
      }
    }
    const winnerKey = metrics.promptWinners[p.id] ?? null;
    return { id: p.id, text: p.text, intent: p.intent, winner: winnerKey ? (metrics.brands.find((b) => b.key === winnerKey)?.name ?? null) : null, winnerIsTarget: winnerKey === "target", perEngine };
  });

  const totalCost = await reportCost(reportId);
  await db
    .update(schema.reports)
    .set({
      status: "complete",
      score: metrics.score,
      metrics: {
        ...metrics,
        prompts: promptRows,
        quotes,
        factErrors,
        unconfirmedClaims,
        outreach,
        competitorPages: rivalPages,
        site: siteSummary(site),
        engineVia: engineViaFromRuns(resolved.map((x) => ({ e: x.e, demo: x.r!.demo, id: x.r!.adapter.id })), runs),
        ...(fixkitPending ? { fixkitPending: true, fixkitAttempts: 0 } : {}),
      },
      recommendations: fixes,
      fixkit,
      summary,
      costUsd: totalCost.toFixed(6),
      completedAt: new Date(),
      lockedUntil: null,
      error: null,
    })
    .where(eq(schema.reports.id, reportId));
  await progress(reportId, "complete", "Your report is ready.");
  refreshPublicPages(report);
  await db.insert(schema.events).values({ name: "report_completed", reportId, props: { kind, cost: totalCost, demo: anyDemo } });
  if (totalCost > preset.budgetUsd) console.warn(`[runner] report ${reportId} cost $${totalCost.toFixed(2)} > budget $${preset.budgetUsd}`);
  if (report.email && kind !== "leaderboard") await sendReportReady(reportId).catch((e) => console.error("[email]", e));
}

/** Public pages built from reports (leaderboards, /sample) are cached: refresh them when their report completes. */
function refreshPublicPages(report: Report) {
  try {
    if (report.kind === "leaderboard") revalidateTag("leaderboards", "max");
    if (report.source === "sample") revalidateTag("sample", "max");
  } catch (e) {
    // Outside a request (scripts/smoke.ts) there is no cache to refresh; the pages pick it up on their own schedule.
    console.warn("[runner] couldn't refresh cached pages", e instanceof Error ? e.message : e);
  }
}

/** How each engine's answers were actually collected: the most common source among its successful runs (fallbacks included). */
function engineViaFromRuns(resolved: { e: EngineId; demo: boolean; id: EngineId }[], runs: { engine: string; ok: boolean; collectedVia: string | null; model: string | null }[]) {
  return Object.fromEntries(
    resolved.map(({ e, demo, id }) => {
      if (demo) return [e, "demo"];
      const counts = new Map<string, number>();
      for (const r of runs) {
        if (r.engine !== e || !r.ok) continue;
        const key = r.collectedVia?.startsWith("fallback:") ? r.collectedVia.slice(9) : r.model === "serpapi" ? "Google results page, collected via SerpApi" : id;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      return [e, top ?? id];
    }),
  );
}

function providerOf(id: EngineId, via?: string) {
  if (via === "serpapi") return "serpapi" as const;
  return ({ chatgpt_app: "dataforseo", gemini_app: "dataforseo", google_aio: "dataforseo", perplexity_api: "perplexity", claude_api: "anthropic", chatgpt_api: "openai", gemini_api: "google", web_answer: "contextdev" } as const)[id];
}

async function reportCost(reportId: string) {
  const db = await getDb();
  const [r] = await db
    .select({ total: sql<string>`coalesce(sum(${schema.costLedger.costUsd}),0)` })
    .from(schema.costLedger)
    .where(eq(schema.costLedger.reportId, reportId));
  return Number(r?.total ?? 0);
}

function siteSummary(s: SiteAnalysis) {
  return {
    brandName: s.brandName,
    logo: s.logo,
    primaryColor: s.primaryColor,
    category: s.profile.category,
    oneLiner: s.profile.oneLiner,
    urlInventory: s.urlInventory,
    pages: s.pages,
    usedContextDev: s.usedContextDev,
  };
}

export type QuoteSet = {
  aboutYou: { engine: string; prompt: string; quote: string; sentiment: number }[];
  insteadOfYou: { engine: string; prompt: string; quote: string; brand: string }[];
};

function collectQuotes(answers: ExtractedAnswer[], promptText: Map<string, string>, leaderKey?: string): QuoteSet {
  const aboutYou: QuoteSet["aboutYou"] = [];
  const insteadOfYou: QuoteSet["insteadOfYou"] = [];
  const engines = [...new Set(answers.map((a) => a.engine))];
  for (const e of engines) {
    const mine = answers
      .filter((a) => a.engine === e && a.quotes["target"])
      .map((a) => ({ engine: e, prompt: promptText.get(a.promptId) ?? "", quote: cleanQuote(a.quotes["target"]), sentiment: a.sentiment["target"] ?? 0 }))
      // Skip sentences that just echo the question back ("Here are some options for 'Is X good?'").
      .filter((q) => !echoes(q.quote, q.prompt))
      .sort((a, b) => b.sentiment - a.sentiment);
    if (mine.length) {
      aboutYou.push(mine[0]);
      if (mine.length > 1 && mine[mine.length - 1].sentiment < mine[0].sentiment) aboutYou.push(mine[mine.length - 1]);
    } else {
      const other = answers.find((a) => a.engine === e && !a.brandsInOrder.includes("target") && (leaderKey ? a.quotes[leaderKey] : Object.keys(a.quotes).length));
      if (other) {
        const key = leaderKey && other.quotes[leaderKey] ? leaderKey : Object.keys(other.quotes)[0];
        insteadOfYou.push({ engine: e, prompt: promptText.get(other.promptId) ?? "", quote: cleanQuote(other.quotes[key]), brand: key });
      }
    }
  }
  return { aboutYou, insteadOfYou };
}

function echoes(quote: string, prompt: string) {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  const p = norm(prompt);
  return p.length > 12 && norm(quote).includes(p.slice(0, Math.min(40, p.length)));
}

/**
 * The site's key pages as text, for the fact check's "is this quote really on the site?" test. Site analyses cached
 * before page texts were stored are re-scraped (a handful of pages, only for Pro reports with claims to check).
 */
async function sitePageTexts(site: SiteAnalysis, reportId: string): Promise<SitePageText[]> {
  if (site.pageTexts?.length) return site.pageTexts;
  const urls = site.pages.map((p) => p.url).slice(0, 6);
  const scraped = await Promise.all(urls.map((u) => cdev.scrape(u, { reportId })));
  return scraped.filter((x): x is cdev.ScrapeResult => !!x?.markdown).map((x) => ({ url: x.url, text: x.markdown.slice(0, 12_000) }));
}

/** Writes a Pro fix kit again from what the finished report stored (profile from the brand row, metrics from the report). */
async function fixKitFromStored(r: Report) {
  const db = await getDb();
  const m = r.metrics as StoredMetrics;
  const [brand] = r.brandId
    ? await db.select().from(schema.brands).where(eq(schema.brands.id, r.brandId))
    : await db.select().from(schema.brands).where(eq(schema.brands.domain, r.domain));
  const profile = (brand?.siteAnalysis as SiteAnalysis | null)?.profile ?? (brand?.profile as SiteAnalysis["profile"] | null);
  if (!profile) return null;
  return writeFixKit({
    profile,
    domain: r.domain,
    topCompetitors: m.brands.filter((b) => !b.isTarget).slice(0, 3).map((b) => b.name),
    missedPrompts: m.prompts.filter((p) => !p.winnerIsTarget && p.intent !== "branded").map((p) => p.text),
    outreach: m.outreach as OutreachTarget[],
    factErrors: m.factErrors ?? [],
    reportId: r.id,
  });
}

/** The admin alert after the last automatic fix kit retry failed, with the exact step to queue it again. */
export function fixkitFailedAlert(r: Pick<Report, "id" | "kind" | "domain" | "orderId">, retries: number) {
  const requeue = `update reports set metrics = (metrics - 'fixkitFailed') || '{"fixkitPending": true, "fixkitAttempts": 0}'::jsonb where id = '${r.id}' and fixkit is null;`;
  return [
    `The fix kit for a ${r.kind}${r.orderId ? " (PAID)" : ""} report for ${r.domain} failed at completion and on ${retries} retries.`,
    `The report now tells the customer the fix kit couldn't be drafted and to email us (or their agency) for it.`,
    "",
    `Check the OpenAI key and balance, then either write the kit by hand or queue it again. To queue it again, run this in the database (Neon SQL editor); the next resume run (every few minutes) retries it, up to ${retries} more times:`,
    "",
    requeue,
    "",
    `Admin: ${appUrl}/admin`,
    `Report: ${r.id}`,
  ].join("\n");
}

/**
 * Retries Pro fix kits that couldn't be written when the report completed (see FIXKIT_RETRY_AFTER_MIN). Each retry is
 * claimed atomically on the stored attempt count, so overlapping schedule runs never write it twice. On success the
 * pending flag is cleared and the report shows the kit; after the last failed retry the pending flag is cleared too
 * (`fixkitFailed` set, so the report stops promising it) and the owner is alerted with the step to queue it again.
 */
export async function retryPendingFixKits(limit = 2, now = new Date()) {
  const db = await getDb();
  const R = schema.reports;
  const rows = await db
    .select()
    .from(R)
    .where(
      and(
        eq(R.status, "complete"),
        isNull(R.fixkit),
        sql`${R.metrics}->>'fixkitPending' = 'true'`,
        // Exhausted rows must never fill the window and starve newer pending kits.
        sql`coalesce((${R.metrics}->>'fixkitAttempts')::int, 0) < ${FIXKIT_MAX_RETRIES}`,
      ),
    )
    .orderBy(R.completedAt)
    .limit(20);
  let tried = 0;
  for (const r of rows) {
    if (tried >= limit) break;
    const done = Number((r.metrics as { fixkitAttempts?: number }).fixkitAttempts ?? 0);
    if (!fixkitRetryDue(done, r.completedAt, now)) continue;
    const claimed = await db
      .update(R)
      .set({ metrics: sql`jsonb_set(${R.metrics}, '{fixkitAttempts}', to_jsonb(${done + 1}::int))` })
      .where(and(eq(R.id, r.id), isNull(R.fixkit), sql`coalesce((${R.metrics}->>'fixkitAttempts')::int, 0) = ${done}`))
      .returning({ id: R.id });
    if (!claimed.length) continue;
    tried++;
    const kit = await fixKitFromStored(r).catch((e) => {
      console.error("[fixkit retry]", r.id, e);
      return null;
    });
    if (kit) {
      await db.update(R).set({ fixkit: kit, metrics: sql`${R.metrics} - 'fixkitPending'` }).where(eq(R.id, r.id));
      try {
        revalidateTag(`report-pdf:${r.id}`, "max");
      } catch {}
      console.log(`[fixkit retry] ${r.id}: fix kit written on retry ${done + 1}`);
    } else if (done + 1 >= FIXKIT_MAX_RETRIES) {
      // No more automatic retries: stop telling the customer it "will appear automatically". With the pending flag
      // cleared the report says the kit couldn't be drafted and to contact us (or their agency) for it.
      await db
        .update(R)
        .set({ metrics: sql`(${R.metrics} - 'fixkitPending') || '{"fixkitFailed": true}'::jsonb` })
        .where(and(eq(R.id, r.id), isNull(R.fixkit)));
      try {
        revalidateTag(`report-pdf:${r.id}`, "max");
      } catch {}
      await sendAdminAlert(`Fix kit still missing: ${r.domain}`, fixkitFailedAlert(r, FIXKIT_MAX_RETRIES)).catch((e) => console.error("[fixkit alert]", e));
    }
  }
  return tried;
}

/** Resume stalled/queued reports (called by the cron endpoint). */
export async function resumeStalled(limit = 3) {
  const db = await getDb();
  const now = new Date();
  const rows = await db
    .select({ id: schema.reports.id })
    .from(schema.reports)
    .where(
      and(
        inArray(schema.reports.status, ["queued", "site_analysis", "prompting", "running_engines", "extracting", "scoring", "recommending"]),
        or(isNull(schema.reports.lockedUntil), lt(schema.reports.lockedUntil, now)),
        lt(schema.reports.attempts, 4),
      ),
    )
    // Paid reports first, then oldest first: free checks never hold up a customer's report.
    .orderBy(sql`(${schema.reports.orderId} is not null or ${schema.reports.agencyId} is not null) desc`, schema.reports.createdAt)
    .limit(limit);
  for (const r of rows) await runReport(r.id);
  return rows.length;
}
