import { NextRequest } from "next/server";
import { clientKey, freeSpendCapReached } from "@/lib/guards";
import { z } from "zod";
import { eq, gte, sql, and } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { normalizeDomain } from "@/lib/domains";
import { rateLimit, track } from "@/lib/reports";
import { createTrialAgency } from "@/lib/fulfill";

const Body = z.object({ email: z.string().email().max(200), agencyDomain: z.string().min(3).max(200), company: z.string().optional() });
const TRIALS_PER_DAY = 25; // cost control: each trial can run one Snapshot

/** One free white-label Snapshot for a real agency (work email on the agency's own domain). */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || p.data.company) return Response.json({ error: "Enter your work email and agency website." }, { status: 400 });
  const domain = normalizeDomain(p.data.agencyDomain);
  if (!domain) return Response.json({ error: "That doesn't look like a valid website." }, { status: 400 });
  const email = p.data.email.trim().toLowerCase();
  const emailDomain = email.split("@")[1] ?? "";
  if (emailDomain !== domain && !emailDomain.endsWith(`.${domain}`)) {
    return Response.json({ error: `Please use your email at ${domain} (we check it's your agency).` }, { status: 400 });
  }
  const ip = clientKey(req);
  if (!(await rateLimit(`trial:ip:${ip}`, 2, 864e5))) return Response.json({ error: "Too many trials from this network today. Try again tomorrow, or start with the $129 starter pack (unused credits are refundable within 14 days)." }, { status: 429 });

  const db = await getDb();
  const [existing] = await db.select({ id: schema.agencies.id }).from(schema.agencies).where(eq(schema.agencies.domain, domain)).limit(1);
  if (existing) return Response.json({ error: "Your agency already has an account. Sign in instead.", signin: true }, { status: 409 });
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.events)
    .where(and(eq(schema.events.name, "agency_trial"), gte(schema.events.createdAt, new Date(Date.now() - 864e5))));
  if (n >= TRIALS_PER_DAY) return Response.json({ error: "Today's free trials are taken. Try again tomorrow, or start with the $129 starter pack." }, { status: 429 });

  if (await freeSpendCapReached()) return Response.json({ error: "Today's free trials are taken. Try again tomorrow, or start with the $129 starter pack." }, { status: 429 });
  await createTrialAgency(email, domain);
  await track("agency_trial", { domain });
  return Response.json({ ok: true });
}
