import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { toView } from "@/lib/view-load";
import type { ViewReport } from "@/lib/view";
import { ensureShareToken } from "@/lib/reports";
import { answerStats } from "@/lib/report-stats";
import type { AnswerStats } from "@/lib/report-numbers";

/**
 * The latest completed report created with source "sample", as a view. Cached (and prerendered into
 * /sample) until a new sample report completes (the runner refreshes tag "sample") or a day passes.
 * A database error is cached only briefly so a blip at build time doesn't hide the sample for a day.
 */
export async function getSampleView(): Promise<ViewReport | null> {
  "use cache";
  cacheTag("sample");
  try {
    const db = await getDb();
    const [r] = await db
      .select()
      .from(schema.reports)
      .where(and(eq(schema.reports.source, "sample"), eq(schema.reports.status, "complete")))
      .orderBy(desc(schema.reports.completedAt))
      .limit(1);
    cacheLife("days");
    return r?.metrics ? toView(r) : null;
  } catch (e) {
    console.error("[sample] load failed", e);
    cacheLife("minutes");
    return null;
  }
}

/**
 * What makes every number on /sample clickable: the sample's read-only share link to its raw answers (created on
 * first use; the sample is public anyway) and the branded/unbranded tallies for the headline. Cached with the sample.
 */
export async function getSampleExtras(r: ViewReport): Promise<{ answersHref?: string; stats: AnswerStats | null }> {
  "use cache";
  cacheTag("sample");
  cacheLife("days");
  let answersHref: string | undefined;
  try {
    const share = await ensureShareToken({ id: r.id });
    answersHref = `/r/${r.id}/answers?s=${encodeURIComponent(share)}`;
  } catch (e) {
    console.error("[sample] share link failed", e);
  }
  return { answersHref, stats: await answerStats(r) };
}
