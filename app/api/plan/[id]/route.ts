import { NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { getReport, reportAccess } from "@/lib/reports";

const Body = z
  .object({
    t: z.string().max(200).optional(),
    s: z.string().max(200).optional(),
    taskId: z.string().max(80).regex(/^(fix|post|rerun):[\w.-]+$/),
    done: z.boolean(),
  })
  .refine((b) => b.t || b.s);

/**
 * Tick / untick one action-plan task. The owner (?t=) and anyone with the team link (?s=) can update it: it's a shared
 * team checklist. Nothing else about the report can be changed with the team link.
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/plan/[id]">) {
  const { id } = await ctx.params;
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const r = await getReport(id);
  if (!r || !reportAccess(r, p.data.t, p.data.s) || r.status !== "complete") return Response.json({ error: "Not found" }, { status: 404 });
  if (Object.keys((r.planState as Record<string, boolean> | null) ?? {}).length > 200) return Response.json({ error: "Too many tasks" }, { status: 400 });
  const db = await getDb();
  // Atomic merge: concurrent ticks (two teammates, or fast clicks) never overwrite each other.
  const [row] = await db
    .update(schema.reports)
    .set({ planState: sql`coalesce(${schema.reports.planState}, '{}'::jsonb) || jsonb_build_object(${p.data.taskId}::text, ${p.data.done}::boolean)` })
    .where(eq(schema.reports.id, id))
    .returning({ state: schema.reports.planState });
  const state = row?.state ?? {};
  return Response.json({ ok: true, state });
}
