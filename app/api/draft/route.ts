import { NextRequest } from "next/server";
import { clientKey, freeSpendCapReached } from "@/lib/guards";
import { z } from "zod";
import { asc, eq } from "drizzle-orm";
import { normalizeDomain } from "@/lib/domains";
import { createReport, getReport, rateLimit, tokenOk, track } from "@/lib/reports";
import { prepare } from "@/lib/pipeline/runner";
import { upgradableSnapshot } from "@/lib/upgrade";
import { getDb, schema } from "@/lib/db";
import type { Competitor } from "@/lib/pipeline/site";
import { PRESETS } from "@/lib/pipeline/presets";
import { intentMix } from "@/lib/pipeline/prompts";
import { seedUpgradePrompts } from "./seed";

export const maxDuration = 300;

const Body = z.object({
  tier: z.enum(["snapshot", "pro"]),
  domain: z.string().min(3).max(200),
  email: z.string().email().optional().or(z.literal("")),
  teaserId: z.string().optional(),
  teaserToken: z.string().optional(),
  upgradeFrom: z.string().optional(),
  upgradeToken: z.string().optional(),
});

/** Prepare a draft report: site analysis + competitors + buyer questions, for review before payment. */
export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const domain = normalizeDomain(parsed.data.domain);
  if (!domain) return Response.json({ error: "That doesn't look like a valid website." }, { status: 400 });
  const ip = clientKey(req);
  if (!(await rateLimit(`draft:ip:${ip}`, 12, 864e5))) return Response.json({ error: "Too many previews today." }, { status: 429 });
  if (await freeSpendCapReached()) return Response.json({ error: "We're very busy right now. Please try again in a little while, or email us and we'll set up your report." }, { status: 503 });

  // Reuse competitors found by the teaser (saves cost, keeps results consistent).
  let competitors: Competitor[] | null = null;
  if (parsed.data.teaserId) {
    const t = await getReport(parsed.data.teaserId);
    if (t && tokenOk(t.accessToken, parsed.data.teaserToken) && t.domain === domain) competitors = (t.competitors as Competitor[]) ?? null;
  }
  // Upgrading a Snapshot: keep its competitors so the two reports line up.
  const up = parsed.data.upgradeFrom ? await upgradableSnapshot(parsed.data.upgradeFrom, parsed.data.upgradeToken) : null;
  const isUp = !!up && up.domain === domain;
  if (isUp) competitors = (up!.competitors as Competitor[]) ?? competitors;
  const r = await createReport({
    kind: parsed.data.tier,
    domain,
    email: parsed.data.email || null,
    status: "draft",
    competitors,
    source: isUp ? "upgrade" : "checkout",
    parentReportId: isUp ? up!.id : null,
  });
  try {
    const prep = await prepare(r);
    // Upgrade: ask the Snapshot's questions again first, so the Pro Report can show what changed since the Snapshot.
    let prompts: { text: string; intent: string }[] = prep.prompts;
    if (isUp && parsed.data.tier === "pro") {
      const db = await getDb();
      const stored = (up!.metrics as { prompts?: { text: string; intent: string }[] } | null)?.prompts;
      const snapshotQs = stored?.length
        ? stored
        : await db.select({ text: schema.prompts.text, intent: schema.prompts.intent }).from(schema.prompts).where(eq(schema.prompts.reportId, up!.id)).orderBy(asc(schema.prompts.position));
      const seeded = seedUpgradePrompts(snapshotQs, prep.prompts, PRESETS.pro.promptCount, intentMix(PRESETS.pro.promptCount));
      if (snapshotQs.length && seeded.length) {
        await db.delete(schema.prompts).where(eq(schema.prompts.reportId, r.id));
        await db.insert(schema.prompts).values(seeded.map((p, i) => ({ reportId: r.id, text: p.text, intent: p.intent, position: i })));
        prompts = seeded;
      }
    }
    await track("draft_prepared", { domain, tier: parsed.data.tier }, r.id);
    return Response.json({
      id: r.id,
      token: r.accessToken,
      domain: r.domain,
      brandName: prep.site.brandName,
      category: prep.site.profile.category,
      logo: prep.site.logo,
      competitors: prep.competitors.map((c) => ({ name: c.name, domain: c.domain })),
      prompts: prompts.map((p) => ({ text: p.text, intent: p.intent })),
    });
  } catch (e) {
    console.error("[draft]", e);
    const db = await getDb();
    await db.update(schema.reports).set({ status: "failed", error: String(e) }).where(eq(schema.reports.id, r.id));
    return Response.json({ error: "We couldn't read that website. Check the address and try again." }, { status: 500 });
  }
}
