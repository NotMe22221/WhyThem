import { NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { adminPasswordOk, isAdmin } from "@/lib/session";
import { adminLoginAttempt } from "@/lib/admin-login";
import { clientKey } from "@/lib/guards";
import { createReport, kickoff } from "@/lib/reports";
import { normalizeDomain } from "@/lib/domains";
import { slugify } from "@/lib/leaderboards";

/**
 * Admin-only leaderboard API, for scripts and the owner's tools: the same actions as /admin/leaderboards.
 * Auth: the admin session cookie, or `Authorization: Bearer <ADMIN_PASSWORD>`. A bearer attempt goes through the same
 * brute-force brake as the /admin sign-in form (wrong passwords count per IP and overall), so this adds no easier way in.
 */
async function authorized(req: NextRequest): Promise<Response | null> {
  if (await isAdmin()) return null;
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  if (!m) return new Response("Not found", { status: 404 });
  const result = await adminLoginAttempt(clientKey(req), adminPasswordOk(m[1].trim()));
  if (result === "ok") return null;
  return Response.json({ error: result === "limit" ? "Too many wrong attempts. Try again in an hour." : "Unauthorized" }, { status: result === "limit" ? 429 : 401 });
}

export async function GET(req: NextRequest) {
  const denied = await authorized(req);
  if (denied) return denied;
  const db = await getDb();
  const boards = await db.select().from(schema.leaderboards).orderBy(desc(schema.leaderboards.updatedAt));
  const ids = boards.map((b) => b.reportId).filter((x): x is string => !!x);
  const reports = ids.length
    ? await db.select({ id: schema.reports.id, status: schema.reports.status, error: schema.reports.error }).from(schema.reports).where(inArray(schema.reports.id, ids))
    : [];
  const byId = new Map(reports.map((r) => [r.id, r]));
  return Response.json(
    {
      leaderboards: boards.map((b) => ({
        slug: b.slug,
        category: b.category,
        seed: b.seedDomain,
        published: b.published,
        report: b.reportId ? (byId.get(b.reportId) ?? null) : null,
        url: `/ai-leaderboard/${b.slug}`,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
}

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), category: z.string().trim().min(2).max(80), seed: z.string().min(3).max(200), slug: z.string().max(80).optional() }),
  z.object({ action: z.literal("publish"), slug: z.string().min(1).max(80), published: z.boolean().default(true), notes: z.string().max(4000).optional() }),
  z.object({ action: z.literal("refresh"), slug: z.string().min(1).max(80) }),
]);

export async function POST(req: NextRequest) {
  const denied = await authorized(req);
  if (denied) return denied;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request", issues: parsed.error.issues }, { status: 400 });
  const b = parsed.data;
  const db = await getDb();

  if (b.action === "create") {
    const seed = normalizeDomain(b.seed);
    if (!seed) return Response.json({ error: "Invalid seed domain" }, { status: 400 });
    const slug = slugify(b.slug || b.category);
    const [exists] = await db.select({ id: schema.leaderboards.id }).from(schema.leaderboards).where(eq(schema.leaderboards.slug, slug));
    if (exists) return Response.json({ error: "Slug already exists", slug }, { status: 409 });
    const r = await createReport({ kind: "leaderboard", domain: seed, source: "leaderboard", status: "queued" });
    await db.insert(schema.leaderboards).values({ slug, category: b.category, seedDomain: seed, reportId: r.id });
    await kickoff(r.id);
    return Response.json({ ok: true, slug, reportId: r.id });
  }

  const [lb] = await db.select().from(schema.leaderboards).where(eq(schema.leaderboards.slug, b.slug));
  if (!lb) return Response.json({ error: "No such leaderboard" }, { status: 404 });

  if (b.action === "refresh") {
    const r = await createReport({ kind: "leaderboard", domain: lb.seedDomain, source: "leaderboard", status: "queued" });
    await db.update(schema.leaderboards).set({ prevReportId: lb.reportId, reportId: r.id, updatedAt: new Date() }).where(eq(schema.leaderboards.id, lb.id));
    await kickoff(r.id);
    return Response.json({ ok: true, slug: lb.slug, reportId: r.id });
  }

  // publish: only a finished snapshot can go public.
  if (b.published) {
    const [r] = lb.reportId ? await db.select({ status: schema.reports.status }).from(schema.reports).where(eq(schema.reports.id, lb.reportId)) : [];
    if (r?.status !== "complete") return Response.json({ error: "Its report isn't complete yet", status: r?.status ?? null }, { status: 409 });
  }
  await db
    .update(schema.leaderboards)
    .set({ published: b.published, ...(b.notes !== undefined ? { notes: b.notes.trim() || null } : {}), updatedAt: new Date() })
    .where(eq(schema.leaderboards.id, lb.id));
  revalidateTag("leaderboards", { expire: 0 });
  return Response.json({ ok: true, slug: lb.slug, published: b.published });
}
