import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { normalizeDomain } from "@/lib/domains";
import { createReport, getReport, rateLimit, tokenOk, track } from "@/lib/reports";
import { prepare } from "@/lib/pipeline/runner";
import { getDb, schema } from "@/lib/db";
import type { Competitor } from "@/lib/pipeline/site";

export const maxDuration = 300;

const Body = z.object({
  tier: z.enum(["snapshot", "pro"]),
  domain: z.string().min(3).max(200),
  email: z.string().email().optional().or(z.literal("")),
  teaserId: z.string().optional(),
  teaserToken: z.string().optional(),
});

/** Prepare a draft report: site analysis + competitors + buyer questions, for review before payment. */
export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const domain = normalizeDomain(parsed.data.domain);
  if (!domain) return Response.json({ error: "That doesn't look like a valid website." }, { status: 400 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!(await rateLimit(`draft:ip:${ip}`, 12, 864e5))) return Response.json({ error: "Too many previews today." }, { status: 429 });

  // Reuse competitors found by the teaser (saves cost, keeps results consistent).
  let competitors: Competitor[] | null = null;
  if (parsed.data.teaserId) {
    const t = await getReport(parsed.data.teaserId);
    if (t && tokenOk(t.accessToken, parsed.data.teaserToken) && t.domain === domain) competitors = (t.competitors as Competitor[]) ?? null;
  }
  const r = await createReport({ kind: parsed.data.tier, domain, email: parsed.data.email || null, status: "draft", competitors, source: "checkout" });
  try {
    const prep = await prepare(r);
    await track("draft_prepared", { domain, tier: parsed.data.tier }, r.id);
    return Response.json({
      id: r.id,
      token: r.accessToken,
      brandName: prep.site.brandName,
      category: prep.site.profile.category,
      logo: prep.site.logo,
      competitors: prep.competitors.map((c) => ({ name: c.name, domain: c.domain })),
      prompts: prep.prompts.map((p) => ({ text: p.text, intent: p.intent })),
    });
  } catch (e) {
    console.error("[draft]", e);
    const db = await getDb();
    await db.update(schema.reports).set({ status: "failed", error: String(e) }).where(eq(schema.reports.id, r.id));
    return Response.json({ error: "We couldn't read that website. Check the address and try again." }, { status: 500 });
  }
}
