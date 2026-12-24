import "server-only";
import { z } from "zod";
import { sendReportReady } from "@/lib/email";
import { normalizeDomain } from "@/lib/domains";
import { AT_CAPACITY, freeSpendCapReached } from "@/lib/guards";
import { cloneTeaser, createReport, kickoff, rateLimit, recentTeaser, teaserCapReached, teasersToday, track } from "@/lib/reports";

/*
 * Starting a free check, shared by the JSON API (hydrated form) and the native form post (before React loads),
 * so both paths keep the same validation, honeypot, consent rule, per-IP/email caps and spend caps.
 */

export const TeaserBody = z.object({
  domain: z.string().min(3).max(200),
  // Optional: the check works without it (Show HN etc.); with it, we email a copy.
  email: z.union([z.string().email().max(200), z.literal("")]).optional(),
  company: z.string().optional(), // honeypot — must be empty
  source: z.string().max(40).optional(),
  /** Opt-in to follow-up emails. Only meaningful with an email; unticked by default. */
  consent: z.boolean().optional(),
});
export type TeaserInput = z.infer<typeof TeaserBody>;

/** Machine-readable reasons, so the form can offer the right next step. */
export type TeaserErrorCode = "invalid" | "email" | "domain" | "rejected" | "rate_limited" | "rate_limited_email" | "capacity";

export const TEASER_ERRORS: Record<TeaserErrorCode, string> = {
  invalid: "Please enter a valid website (and a valid email, if you add one).",
  email: "Please use your work email.",
  domain: "That doesn't look like a valid website.",
  rejected: "Rejected",
  // The limits are rolling 24-hour windows from the first check, not calendar days.
  rate_limited: "You've used the 3 free checks this network gets in 24 hours.",
  rate_limited_email: "You've used the free checks for this email address in the last 24 hours.",
  capacity: AT_CAPACITY,
};
const STATUS: Record<TeaserErrorCode, number> = { invalid: 400, email: 400, domain: 400, rejected: 400, rate_limited: 429, rate_limited_email: 429, capacity: 503 };

export type TeaserResult = { ok: true; id: string; token: string; reused?: boolean } | { ok: false; code: TeaserErrorCode; error: string; status: number };

const DISPOSABLE = /@(mailinator|guerrillamail|10minutemail|tempmail|yopmail|trashmail|sharklasers|getnada|dispostable)\./i;

const fail = (code: TeaserErrorCode): TeaserResult => ({ ok: false, code, error: TEASER_ERRORS[code], status: STATUS[code] });

/** Read a native (urlencoded or multipart) form post into the same shape as the JSON body. */
export function teaserInputFromForm(fd: FormData) {
  const str = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : undefined;
  };
  return { domain: str("domain") ?? "", email: str("email") ?? "", company: str("company") ?? "", source: str("source"), consent: str("consent") === "on" };
}

/** Which limit stopped a free check, so the message names the right one (per network or per email address). */
export function rateLimitCode(okIp: boolean, okEmail: boolean): "rate_limited" | "rate_limited_email" | null {
  return !okIp ? "rate_limited" : !okEmail ? "rate_limited_email" : null;
}

export async function startTeaser(raw: unknown, ip: string): Promise<TeaserResult> {
  const parsed = TeaserBody.safeParse(raw);
  if (!parsed.success) return fail("invalid");
  const { company, source } = parsed.data;
  const email = parsed.data.email?.trim() || null;
  const consent = !!email && !!parsed.data.consent;
  if (company) return fail("rejected");
  if (email && DISPOSABLE.test(email)) return fail("email");
  const domain = normalizeDomain(parsed.data.domain);
  if (!domain) return fail("domain");

  const [okIp, okEmail] = await Promise.all([
    rateLimit(`teaser:ip:${ip}`, 3, 864e5),
    email ? rateLimit(`teaser:email:${email.toLowerCase()}`, 5, 864e5) : Promise.resolve(true),
  ]);
  const limited = rateLimitCode(okIp, okEmail);
  if (limited) return fail(limited);

  const cached = await recentTeaser(domain);
  if (cached) {
    const copy = await cloneTeaser(cached, email, source ?? "organic", consent);
    await track("teaser_reused", { domain, source, from: cached.id }, copy.id);
    if (email) await sendReportReady(copy.id).catch((e) => console.error("[email]", e));
    return { ok: true, id: copy.id, token: copy.accessToken, reused: true };
  }
  // Hard caps: the result page polls and would start a queued check anyway, so refuse instead of queueing.
  if (teaserCapReached(await teasersToday()) || (await freeSpendCapReached())) {
    await track("teaser_capacity", { domain, source });
    return fail("capacity");
  }
  const r = await createReport({ kind: "teaser", domain, email, source: source ?? "organic", marketingConsent: consent });
  await track("teaser_started", { domain, source }, r.id);
  await kickoff(r.id);
  return { ok: true, id: r.id, token: r.accessToken };
}

/**
 * Where a native form post goes back to on an error: the page it came from (same origin only), with the error
 * code and the visitor's domain so the form can show the message and keep their input.
 */
export function backUrl(referer: string | null, origin: string, code: TeaserErrorCode, domain: string, source?: string): string {
  let path = "/";
  try {
    if (referer) {
      const u = new URL(referer);
      if (u.origin === origin) path = u.pathname;
    }
  } catch {}
  const qs = new URLSearchParams({ check_error: code });
  if (domain) qs.set("domain", domain.slice(0, 200));
  if (source) qs.set("form", source.slice(0, 40));
  return `${path}?${qs}#check`;
}
