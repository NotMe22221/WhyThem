import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { createReport, getReport, kickoff, rateLimit, tokenOk, track } from "@/lib/reports";
import { rerunStatus } from "@/lib/rerun";
import { appUrl } from "@/lib/env";

export const maxDuration = 800;

/** Start the included re-run: same questions, same competitors, fresh site read and fresh AI answers. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/rerun/[id]">) {
  const { id } = await ctx.params;
  const p = z.object({ t: z.string() }).safeParse(await req.json().catch(() => null));
  const r = await getReport(id);
  if (!p.success || !r || !tokenOk(r.accessToken, p.data.t)) return Response.json({ error: "Not found" }, { status: 404 });
  const st = await rerunStatus(r);
  if (st.state === "used") return Response.json({ url: `${appUrl}/r/${st.childId}?t=${st.childToken}` });
  if (st.state !== "available") return Response.json({ error: "Your re-run isn't available right now." }, { status: 400 });
  // One re-run per report, even with double clicks.
  if (!(await rateLimit(`rerun:${r.id}`, 1, 3650 * 864e5))) return Response.json({ error: "Your re-run has already started. Check your email for the link." }, { status: 409 });

  const db = await getDb();
  const child = await createReport({
    kind: r.kind as "snapshot" | "pro",
    domain: r.domain,
    email: r.email,
    source: "rerun",
    status: "queued",
    competitors: r.competitors,
    whiteLabel: r.whiteLabel,
    parentReportId: r.id,
  });
  const prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, r.id)).orderBy(schema.prompts.position);
  if (prompts.length) {
    await db.insert(schema.prompts).values(prompts.map((x) => ({ reportId: child.id, text: x.text, intent: x.intent, position: x.position, userEdited: x.userEdited })));
  }
  // Same order → paid-report safeguards (no demo data in production) apply to the re-run too.
  await db.update(schema.reports).set({ orderId: r.orderId }).where(eq(schema.reports.id, child.id));
  await track("rerun_started", { kind: r.kind }, child.id);
  await kickoff(child.id);
  return Response.json({ url: `${appUrl}/r/${child.id}?t=${child.accessToken}` });
}
