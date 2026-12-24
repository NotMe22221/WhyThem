import "server-only";
import { and, asc, eq, inArray, or, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import type { StoredMetrics } from "@/lib/view";
import type { TrackedBrand } from "@/lib/analysis/matcher";
import { answerRow, dfyOfferState, DFY_TAKEN_STATUSES, tallyAnswers, trackedBrands, type AnswerRow, type AnswerStats } from "@/lib/report-numbers";

export type AnswerIndex = {
  rows: AnswerRow[];
  prompts: { id: string; text: string; intent: string }[];
};

/**
 * Every stored answer of a finished report, reduced to which brands it names and recommends (the same matcher the
 * score uses), without the answer text. A finished report's answers never change, so this is cached per completion;
 * the report page, /answers and the PDF all read it, so their numbers agree.
 *
 * Remote cache: shared across instances and kept between requests (plain "use cache" is per instance and short-lived on
 * serverless), so the full answer text is read from the database once per completion, not on every view or page click.
 * The cached value is small: ids, keys and brand lists, no text.
 */
export async function answerIndex(reportId: string, completedAtMs: number, brands: TrackedBrand[]): Promise<AnswerIndex> {
  "use cache: remote";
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
        // Matched at run time with the target's aliases (not stored on the report): keeps alias-only mentions counted.
        order: sql<string[] | null>`${schema.engineRuns.extraction} -> 'brandsInOrder'`,
      })
      .from(schema.engineRuns)
      .where(eq(schema.engineRuns.reportId, reportId)),
  ]);
  return { prompts, rows: runs.map((r) => answerRow(r, brands)) };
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

/**
 * The Done-for-you offer on an owner's Pro report: "offer" only when the checkout would accept the upgrade, "taken" when
 * a Done-for-you order already covers it (for this report, or for the same Pro payment), else null.
 * After the WS4 merge this can defer to lib/dfy-upgrade.ts (dfyUpgradeFor), which applies the same rules.
 */
export async function dfyOffer(r: {
  id: string;
  kind: string;
  status: string;
  source: string | null;
  agencyId: string | null;
  whiteLabel: unknown;
  orderId: string | null;
}): Promise<"offer" | "taken" | null> {
  if (dfyOfferState(r, { tier: "pro", status: "paid" }, false) === null) return null; // cheap checks before any query
  try {
    const db = await getDb();
    const O = schema.orders;
    const [proOrder] = await db.select({ id: O.id, tier: O.tier, status: O.status }).from(O).where(eq(O.id, r.orderId!));
    if (!proOrder) return null;
    const taken = await db
      .select({ id: O.id })
      .from(O)
      .where(
        and(
          eq(O.tier, "dfy"),
          inArray(O.status, [...DFY_TAKEN_STATUSES]),
          or(eq(O.reportId, r.id), sql`${O.metadata}->>'dfyFor' = ${r.id}`, sql`${O.metadata}->>'proOrderId' = ${proOrder.id}`),
        ),
      )
      .limit(1);
    return dfyOfferState(r, proOrder, taken.length > 0);
  } catch (e) {
    console.error("[dfy-offer]", e);
    return null;
  }
}
