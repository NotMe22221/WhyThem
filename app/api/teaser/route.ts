import { sendReportReady } from "@/lib/email";
import { NextRequest } from "next/server";
import { z } from "zod";
import { normalizeDomain } from "@/lib/domains";
import { AT_CAPACITY, clientKey, freeSpendCapReached } from "@/lib/guards";
import { cloneTeaser, createReport, kickoff, rateLimit, recentTeaser, teaserCapReached, teasersToday, track } from "@/lib/reports";

export const maxDuration = 300;

const Body = z.object({
  domain: z.string().min(3).max(200),
  // Optional: the check works without it (Show HN etc.); with it, we email a copy.
  email: z.union([z.string().email().max(200), z.literal("")]).optional(),
  company: z.string().optional(), // honeypot — must be empty
  source: z.string().max(40).optional(),
  /** Opt-in to follow-up emails. Only meaningful with an email; unticked by default. */
  consent: z.boolean().optional(),
});

const DISPOSABLE = /@(mailinator|guerrillamail|10minutemail|tempmail|yopmail|trashmail|sharklasers|getnada|dispostable)\./i;

export async function POST(req: NextRequest) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Please enter a valid website (and a valid email, if you add one)." }, { status: 400 });
  const { company, source } = parsed.data;
  const email = parsed.data.email?.trim() || null;
  const consent = !!email && !!parsed.data.consent;
  if (company) return Response.json({ error: "Rejected" }, { status: 400 });
  if (email && DISPOSABLE.test(email)) return Response.json({ error: "Please use your work email." }, { status: 400 });
  const domain = normalizeDomain(parsed.data.domain);
  if (!domain) return Response.json({ error: "That doesn't look like a valid website." }, { status: 400 });

  const ip = clientKey(req);
  const [okIp, okEmail] = await Promise.all([
    rateLimit(`teaser:ip:${ip}`, 3, 864e5),
    email ? rateLimit(`teaser:email:${email.toLowerCase()}`, 5, 864e5) : Promise.resolve(true),
  ]);
  if (!okIp || !okEmail) return Response.json({ error: "You've hit today's free check limit. Try again tomorrow, or get the full report." }, { status: 429 });

  const cached = await recentTeaser(domain);
  if (cached) {
    const copy = await cloneTeaser(cached, email, source ?? "organic", consent);
    await track("teaser_reused", { domain, source, from: cached.id }, copy.id);
    if (email) await sendReportReady(copy.id).catch((e) => console.error("[email]", e));
    return Response.json({ id: copy.id, token: copy.accessToken, reused: true });
  }
  // Hard caps: the result page polls and would start a queued check anyway, so refuse instead of queueing.
  if (teaserCapReached(await teasersToday()) || (await freeSpendCapReached())) {
    await track("teaser_capacity", { domain, source });
    return Response.json({ error: AT_CAPACITY }, { status: 503 });
  }
  const r = await createReport({ kind: "teaser", domain, email, source: source ?? "organic", marketingConsent: consent });
  await track("teaser_started", { domain, source }, r.id);
  await kickoff(r.id);
  return Response.json({ id: r.id, token: r.accessToken });
}
