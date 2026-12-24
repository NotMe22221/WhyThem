import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { createReport, getReport, kickoff, tokenOk, track } from "@/lib/reports";
import { rerunStatus } from "@/lib/rerun";
import { carriedPlanState } from "@/lib/plan";
import { isUniqueViolation } from "@/lib/db-errors";
import { appUrl } from "@/lib/env";

export const maxDuration = 800;

type Report = NonNullable<Awaited<ReturnType<typeof getReport>>>;
const childUrl = (c: { id: string; accessToken: string }) => `${appUrl}/r/${c.id}?t=${c.accessToken}`;

/**
 * Finish setting up a re-run child (created as a draft): copy the questions, attach the order, then queue it.
 * Safe to call again after a failure part-way: it only copies questions if there are none, and only one call queues it.
 */
async function finishSetup(parent: Report, child: Report) {
  const db = await getDb();
  const [hasPrompt] = await db.select({ id: schema.prompts.id }).from(schema.prompts).where(eq(schema.prompts.reportId, child.id)).limit(1);
  if (!hasPrompt) {
    const prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, parent.id)).orderBy(schema.prompts.position);
    if (prompts.length) {
      await db.insert(schema.prompts).values(prompts.map((x) => ({ reportId: child.id, text: x.text, intent: x.intent, position: x.position, userEdited: x.userEdited })));
    }
  }
  // Same order → paid-report safeguards (no demo data in production) apply to the re-run too. The re-run's plan
  // starts with the fixes already ticked off on the original (fix ids are stable across runs).
  const queued = await db
    .update(schema.reports)
    .set({ orderId: parent.orderId, status: "queued", planState: { ...carriedPlanState(parent.planState), ...(child.planState ?? {}) } })
    .where(and(eq(schema.reports.id, child.id), eq(schema.reports.status, "draft")))
    .returning({ id: schema.reports.id });
  if (queued.length) {
    await track("rerun_started", { kind: parent.kind }, child.id);
    await kickoff(child.id);
  }
}

/** Start the included re-run: same questions, same competitors, fresh site read and fresh AI answers. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/rerun/[id]">) {
  const { id } = await ctx.params;
  const p = z.object({ t: z.string() }).safeParse(await req.json().catch(() => null));
  const r = await getReport(id);
  if (!p.success || !r || !tokenOk(r.accessToken, p.data.t)) return Response.json({ error: "Not found" }, { status: 404 });

  const resume = async (childId: string) => {
    const child = await getReport(childId);
    if (!child) return Response.json({ error: "Your re-run isn't available right now." }, { status: 400 });
    if (child.status === "draft") await finishSetup(r, child); // an earlier attempt stopped part-way
    return Response.json({ url: childUrl(child) });
  };

  const st = await rerunStatus(r);
  if (st.state === "used") return resume(st.childId);
  if (st.state !== "available") return Response.json({ error: "Your re-run isn't available right now." }, { status: 400 });

  // One re-run per report: the database's unique index (reports_one_rerun) refuses a second child, even with
  // parallel clicks. Nothing is used up unless the child report really exists.
  let child: Report;
  try {
    child = await createReport({
      kind: r.kind as "snapshot" | "pro",
      domain: r.domain,
      email: r.email,
      source: "rerun",
      status: "draft",
      competitors: r.competitors,
      whiteLabel: r.whiteLabel,
      parentReportId: r.id,
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
    const again = await rerunStatus(r);
    if (again.state === "used") return resume(again.childId);
    return Response.json({ error: "Your re-run has already started. Check your email for the link." }, { status: 409 });
  }
  await finishSetup(r, child);
  return Response.json({ url: childUrl(child) });
}
