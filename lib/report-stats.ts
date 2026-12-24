import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import type { StoredMetrics } from "@/lib/view";
import type { TrackedBrand } from "@/lib/analysis/matcher";
import { brandsIn, tallyAnswers, trackedBrands, type AnswerRow, type AnswerStats } from "@/lib/report-numbers";

export type AnswerIndex = {
  rows: AnswerRow[];
  prompts: { id: string; text: string; intent: string }[];
};

/**
 * Every stored answer of a finished report, reduced to which brands it names and recommends (the same matcher the
 * score uses), without the answer text. A finished report's answers never change, so this is cached per completion;
 * the report page, /answers and the PDF all read it, so their numbers agree.
 */
export async function answerIndex(reportId: string, completedAtMs: number, brands: TrackedBrand[]): Promise<AnswerIndex> {
  "use cache";
  cacheTag(`report-answers:${reportId}`);
  cacheLife("weeks");
  void completedAtMs; // part of the cache key: a re-completed report gets a fresh index
  const db = await getDb();
  const [prompts, runs] = await Promise.all([
    db
      .select({
        id: schema.prompts.id,
        text: schema.prompts.text,
        intent: schema.prompts.intent,
      })
      .from(schema.prompts)
      .where(eq(schema.prompts.reportId, reportId))
      .orderBy(asc(schema.prompts.position)),
    db
      .select({
        id: schema.engineRuns.id,
        promptId: schema.engineRuns.promptId,
        engine: schema.engineRuns.engine,
        run: schema.engineRuns.run,
        ok: schema.engineRuns.ok,
        noResult: schema.engineRuns.noResult,
        answerText: schema.engineRuns.answerText,
        recs: sql<string[] | null>`${schema.engineRuns.extraction} -> 'recommended'`,
      })
      .from(schema.engineRuns)
      .where(eq(schema.engineRuns.reportId, reportId)),
  ]);
  return {
    prompts,
    rows: runs.map((r) => {
      const found = r.ok && !r.noResult ? brandsIn(r.answerText, brands) : [];
      return {
        id: r.id,
        promptId: r.promptId,
        engine: r.engine,
        run: r.run,
        ok: r.ok,
        noResult: r.noResult,
        brands: found,
        recs: (Array.isArray(r.recs) ? r.recs : []).filter((k) => found.includes(k)),
      };
    }),
  };
}

/** Branded / unbranded tallies for the headline. Null if the answers can't be read (the headline then uses stored numbers). */
export async function answerStats(r: { id: string; completedAt: Date | null; metrics: StoredMetrics }): Promise<AnswerStats | null> {
  try {
    const idx = await answerIndex(r.id, r.completedAt ? new Date(r.completedAt).getTime() : 0, trackedBrands(r.metrics));
    const branded = new Set((r.metrics.prompts ?? []).filter((p) => p.intent === "branded").map((p) => p.id));
    return tallyAnswers(idx.rows, branded);
  } catch (e) {
    console.error("[report-stats]", e);
    return null;
  }
}
