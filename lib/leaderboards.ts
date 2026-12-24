import "server-only";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { getDb, schema } from "@/lib/db";
import type { StoredMetrics } from "@/lib/view";

type Report = typeof schema.reports.$inferSelect;
type Comp = { key: string; name: string; domain: string; discovered?: boolean };

export type LeaderRow = {
  rank: number;
  key: string;
  name: string;
  domain: string | null;
  share: number; // share of AI answers that mention the brand
  sov: number;
  perEngine: Record<string, number>;
  change: number | null; // vs previous snapshot (share points), null if new
};

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/** Ranked brands for a completed leaderboard report (the seed brand is treated like every other brand). */
export function rankRows(r: Report, prev?: Report | null): LeaderRow[] {
  const m = r.metrics as StoredMetrics;
  const comps = (r.competitors as Comp[] | null) ?? [];
  const domainOf = (key: string, isTarget?: boolean) => (isTarget ? r.domain : (comps.find((c) => c.key === key)?.domain ?? null));
  const prevMap = new Map(((prev?.metrics as StoredMetrics | null)?.brands ?? []).map((b) => [b.isTarget ? `t:${prev!.domain}` : b.key, b.mentionRate]));
  return [...m.brands]
    .filter((b) => b.mentionRate > 0)
    .sort((a, b) => b.mentionRate - a.mentionRate || b.sov - a.sov)
    .map((b, i) => {
      const before = prevMap.get(b.isTarget ? `t:${r.domain}` : b.key);
      const d = domainOf(b.key, b.isTarget);
      return {
        rank: i + 1,
        key: b.key,
        name: b.name,
        domain: d && !/\.example$/.test(d) ? d : null,
        share: b.mentionRate,
        sov: b.sov,
        perEngine: b.perEngine as Record<string, number>,
        change: before == null ? null : Math.round(b.mentionRate * 100) - Math.round(before * 100),
      };
    });
}

type Board = typeof schema.leaderboards.$inferSelect;
export type BoardSnapshot = { lb: Board; report: Report; prev: Report | null; prompts: string[] };

const complete = (r: Report | undefined | null): r is Report => !!r && r.status === "complete" && !!r.metrics;

/**
 * The public view of a board, cached for days and refreshed when a board is saved in /admin or a
 * leaderboard report completes (tag "leaderboards"). "none" means no board has this slug (real 404);
 * "draft" boards are only shown to admins. While a refresh is running, the last complete snapshot is
 * shown, so a published board never turns into "still being built".
 */
export async function getBoardPublic(slug: string): Promise<{ status: "none" } | { status: "draft" } | { status: "published"; data: BoardSnapshot | null }> {
  "use cache";
  cacheLife("days");
  cacheTag("leaderboards", `leaderboard:${slug}`);
  const db = await getDb();
  const [lb] = await db.select().from(schema.leaderboards).where(eq(schema.leaderboards.slug, slug));
  if (!lb) return { status: "none" };
  if (!lb.published) return { status: "draft" };
  const ids = [lb.reportId, lb.prevReportId].filter((x): x is string => !!x);
  const reports = ids.length ? await db.select().from(schema.reports).where(inArray(schema.reports.id, ids)) : [];
  const cur = reports.find((r) => r.id === lb.reportId);
  const before = reports.find((r) => r.id === lb.prevReportId);
  const report = complete(cur) ? cur : complete(before) ? before : null;
  if (!report) return { status: "published", data: null };
  const prev = report === cur && complete(before) ? before : null;
  const prompts = (await db.select({ text: schema.prompts.text }).from(schema.prompts).where(eq(schema.prompts.reportId, report.id)).orderBy(asc(schema.prompts.position))).map((p) => p.text);
  return { status: "published", data: { lb, report, prev, prompts } };
}

/** Uncached, any board (admin preview). */
export async function getLeaderboard(slug: string) {
  const db = await getDb();
  const [lb] = await db.select().from(schema.leaderboards).where(eq(schema.leaderboards.slug, slug));
  if (!lb?.reportId) return null;
  const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, lb.reportId));
  if (!r || r.status !== "complete" || !r.metrics) return { lb, report: r ?? null, prev: null, prompts: [] as string[] };
  const [prev] = lb.prevReportId ? await db.select().from(schema.reports).where(eq(schema.reports.id, lb.prevReportId)) : [];
  const prompts = (await db.select({ text: schema.prompts.text }).from(schema.prompts).where(eq(schema.prompts.reportId, r.id)).orderBy(asc(schema.prompts.position))).map((p) => p.text);
  return { lb, report: r, prev: prev?.status === "complete" ? prev : null, prompts };
}

/** Published boards for the index, sitemap, llms.txt and links: cached, refreshed as soon as a board is saved in /admin. */
export async function publishedBoards(): Promise<{ slug: string; category: string; updatedAt: string }[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("leaderboards");
  try {
    const rows = await listLeaderboards(true);
    return rows.map((r) => ({ slug: r.slug, category: r.category, updatedAt: r.updatedAt.toISOString() }));
  } catch (e) {
    console.error("[leaderboards] list failed", e);
    return [];
  }
}

export async function listLeaderboards(onlyPublished = true) {
  const db = await getDb();
  const rows = await db.select().from(schema.leaderboards).orderBy(desc(schema.leaderboards.updatedAt));
  return onlyPublished ? rows.filter((r) => r.published) : rows;
}
