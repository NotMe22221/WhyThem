import { NextRequest } from "next/server";
import { clientKey, freeSpendCapReached } from "@/lib/guards";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { normalizeDomain } from "@/lib/domains";
import { rateLimit, track } from "@/lib/reports";
import { agenciesForEmail, createAgencyLink, isFreeMailDomain, SIGNIN_TTL_MS, TRIAL_TTL_MS, TRIALS_PER_DAY, trialsToday } from "@/lib/agency-auth";
import { sendAgencyAlreadyExists, sendAgencyTrialConfirm } from "@/lib/email";

const Body = z.object({ email: z.string().email().max(200), agencyDomain: z.string().min(3).max(200), company: z.string().optional() });
const FULL = "Today's free trials are taken. Try again tomorrow, or start with the $129 starter pack.";

/**
 * One free white-label Snapshot for a real agency (work email on the agency's own domain).
 * Nothing is created here: we email a confirm link, and the trial account is created when it's used (proof the
 * requester reads that inbox). The answer is the same whether or not the domain already has an account.
 */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success || p.data.company) return Response.json({ error: "Enter your work email and agency website." }, { status: 400 });
  const domain = normalizeDomain(p.data.agencyDomain);
  if (!domain) return Response.json({ error: "That doesn't look like a valid website." }, { status: 400 });
  const email = p.data.email.trim().toLowerCase();
  const emailDomain = email.split("@")[1] ?? "";
  if (isFreeMailDomain(domain) || isFreeMailDomain(emailDomain)) {
    return Response.json({ error: "Please use your email at your agency's own domain (not Gmail, Outlook, etc.)." }, { status: 400 });
  }
  if (emailDomain !== domain && !emailDomain.endsWith(`.${domain}`)) {
    return Response.json({ error: `Please use your email at ${domain} (we check it's your agency).` }, { status: 400 });
  }
  const ip = clientKey(req);
  const [okIp, okEmail] = await Promise.all([rateLimit(`trial:ip:${ip}`, 3, 864e5), rateLimit(`trial:email:${email}`, 3, 864e5)]);
  if (!okIp || !okEmail) return Response.json({ error: "Too many trials from this network today. Try again tomorrow, or start with the $129 starter pack (unused credits are refundable within 14 days)." }, { status: 429 });

  const db = await getDb();
  const [existing] = await db.select({ id: schema.agencies.id }).from(schema.agencies).where(eq(schema.agencies.domain, domain)).limit(1);
  if (existing) {
    const mine = (await agenciesForEmail(email)).includes(existing.id);
    await sendAgencyAlreadyExists(email, domain, mine ? await createAgencyLink({ email, agencyId: existing.id, ttlMs: SIGNIN_TTL_MS }) : null);
    await track("agency_trial_requested", { domain, existing: true });
    return Response.json({ ok: true });
  }
  if ((await trialsToday()) >= TRIALS_PER_DAY || (await freeSpendCapReached())) return Response.json({ error: FULL }, { status: 429 });

  await sendAgencyTrialConfirm(email, domain, await createAgencyLink({ email, payload: { kind: "trial", domain }, ttlMs: TRIAL_TTL_MS }));
  await track("agency_trial_requested", { domain });
  return Response.json({ ok: true });
}
