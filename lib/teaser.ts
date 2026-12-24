import "server-only";
import { z } from "zod";
import { sendReportReady } from "@/lib/email";
import { normalizeDomain } from "@/lib/domains";
import { AT_CAPACITY, freeSpendCapReached } from "@/lib/guards";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { engineName } from "@/lib/report-numbers";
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

/** "Email me this result" errors, shared by the JSON reply and the no-JS redirect (?email_error=<code>). */
export type CaptureErrorCode = "invalid" | "work_email" | "not_found" | "already" | "rate_limited";
export const CAPTURE_ERRORS: Record<CaptureErrorCode, string> = {
  invalid: "Please enter a valid email.",
  work_email: "Please use your work email.",
  not_found: "Not found",
  already: "This result has already been emailed. Check your inbox.",
  rate_limited: "Too many requests today. Try again tomorrow.",
};
export const captureError = (code: unknown): string | null =>
  typeof code === "string" && code in CAPTURE_ERRORS && code !== "not_found" ? CAPTURE_ERRORS[code as CaptureErrorCode] : null;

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

/*
 * Live first answers while a report builds (owner polls only, see app/api/report/[id]/route.ts). A quick text match
 * shows the buyer real answers within the first minute; the final counts come later, from the extraction step.
 */

export type FirstAnswer = {
  /** Engine id (e.g. "chatgpt_app") and its plain name. */
  engine: string;
  engineName: string;
  question: string;
  /** ~200 characters of the answer, markdown and citation markers stripped: the start, or the part that names you. */
  snippet: string;
  /** Quick text match on the brand name, domain or its label (see brandHit); not the final count. */
  namesYou: boolean;
};

export const SNIPPET_MAX = 200;

/** Readable plain text from an engine answer: no markdown, links (text kept), URLs, citation markers or tables. */
export function cleanAnswer(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ") // code blocks
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
    .replace(/\[([^\]]+)\]\((?:[^()]|\([^)]*\))*\)/g, "$1") // links → text
    .replace(/\[\^?\d+(?:\s*[,–-]\s*\d+)*\]|【[^】]*】|\[(?:source|cite)[^\]]*\]/gi, "") // citation markers [1], [^2], [1, 3], 【…】
    .replace(/https?:\/\/[^\s)\]]+/g, "")
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, "") // table separator rows
    .replace(/\|/g, " ")
    .replace(/^\s{0,3}(?:#{1,6}\s*|>\s?|[-*+•]\s+|\d+[.)]\s+)/gm, "") // headings, quotes, list markers
    .replace(/(\*\*|__|\*|_|~~|`)(?=\S)([^*_~`\n]*?\S)\1/g, "$2") // bold, italic, strike, code
    .replace(/\*\*|__|`/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+([.,;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cut cleaned text to `max` characters on a word, with an ellipsis. */
function clip(plain: string, max: number): string {
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max - 1);
  const word = cut.replace(/\s+\S*$/, "");
  return `${(word.length > max * 0.6 ? word : cut).replace(/[\s.,;:–—-]+$/, "")}…`;
}

/** The first `max` characters of an answer, cleaned (see cleanAnswer). */
export function answerSnippet(text: string, max = SNIPPET_MAX): string {
  return clip(cleanAnswer(text), max);
}

/**
 * A snippet of cleaned text that shows the match at `hit`: the start of the answer when the match fits there, otherwise
 * from the start of the sentence with the match (or a few words before it, in a long sentence), led by an ellipsis.
 */
export function snippetAround(plain: string, hit: { index: number; length: number } | null, max = SNIPPET_MAX): string {
  if (!hit || hit.index + hit.length <= max - 1) return clip(plain, max);
  const before = plain.slice(0, hit.index);
  const sentence = Math.max(before.lastIndexOf(". "), before.lastIndexOf("! "), before.lastIndexOf("? ")) + 2;
  let from = sentence >= 2 && hit.index - sentence <= max * 0.4 ? sentence : -1;
  if (from < 0) {
    const space = before.lastIndexOf(" ", Math.max(0, hit.index - 40));
    from = space >= 0 ? space + 1 : Math.max(0, hit.index - 40);
  }
  return `…${clip(plain.slice(from), max - 1)}`;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The parts of a domain a buyer would write: "acme.com" → ["acme.com", "acme"]; "app.get-acme.co.uk" → [..., "get-acme"]. */
export function domainNames(domain: string): string[] {
  const host = domain.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];
  const parts = host.split(".").filter(Boolean);
  if (!parts.length) return [];
  // Second-level suffixes like co.uk, com.au: the label is the one before them.
  const sld = parts.length >= 3 && /^(co|com|org|net|ac|gov)$/.test(parts[parts.length - 2]) ? 3 : 2;
  const label = parts.length >= sld ? parts[parts.length - sld] : parts[0];
  return [host, label].filter((x, i, a) => x && a.indexOf(x) === i);
}

/**
 * Where an answer first names the brand, or null. Whole-word, case-insensitive match on the brand name, the domain and
 * its label (a label shorter than 3 letters is skipped: too many false hits). A name that is one plain word (letters,
 * at most a leading capital: "Notion", "Linear", "monday") could be an everyday word, so it only counts when the answer
 * writes it with a capital ("Notion", "LINEAR"): "the notion of", "a linear workflow" don't. Names with dots, digits,
 * hyphens or inner capitals ("monday.com", "1Password", "HubSpot") match in any case. Quick check only; the report's
 * counts come later.
 */
export function brandHit(text: string, brand: string | null | undefined, domain: string): { index: number; length: number } | null {
  const names = [brand?.trim() ?? "", ...domainNames(domain)]
    .filter((n, i) => n.length >= (i === 0 ? 2 : 3))
    .filter((n, i, a) => a.findIndex((x) => x.toLowerCase() === n.toLowerCase()) === i);
  let best: { index: number; length: number } | null = null;
  for (const name of names) {
    const plainWord = /^\p{Lu}?\p{Ll}+$/u.test(name);
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(name)}(?![\\p{L}\\p{N}])`, "giu");
    for (const m of text.matchAll(re)) {
      if (best && m.index >= best.index) break;
      if (plainWord && !/\p{Lu}/u.test(m[0])) continue;
      best = { index: m.index, length: m[0].length };
      break;
    }
  }
  return best;
}

/** Does this answer name the brand? See brandHit. */
export function namesBrand(text: string, brand: string | null | undefined, domain: string): boolean {
  return brandHit(text, brand, domain) !== null;
}

/**
 * Up to `n` answers for the cards: newest first, one per question and engine, and different engines first (engines
 * answer at different speeds, so the newest few are often all from one). Rows must already be newest first.
 */
export function pickFirstAnswers(
  rows: { engine: string; question: string; answerText: string | null }[],
  opts: { brand?: string | null; domain: string; engineName: (e: string) => string; n?: number },
): FirstAnswer[] {
  const n = opts.n ?? 3;
  const usable = rows.filter((r, i) => !!answerSnippet(r.answerText ?? "") && rows.findIndex((x) => x.engine === r.engine && x.question === r.question) === i);
  const firsts = usable.filter((r, i) => usable.findIndex((x) => x.engine === r.engine) === i);
  const picked = [...firsts, ...usable.filter((r) => !firsts.includes(r))].slice(0, n);
  return usable
    .filter((r) => picked.includes(r))
    .map((r) => {
      // Match on the same cleaned text the card shows, and show the part of it with the match.
      const plain = cleanAnswer(r.answerText!);
      const hit = brandHit(plain, opts.brand, opts.domain);
      return { engine: r.engine, engineName: opts.engineName(r.engine), question: r.question, snippet: snippetAround(plain, hit), namesYou: !!hit };
    });
}

/** Statuses during which the build page shows live answers (engines are being asked, or answers are being read). */
const LIVE = new Set(["running_engines", "extracting", "scoring", "recommending"]);

/**
 * Owner pages poll every few seconds for the whole build. Answers only change while engines are being asked, so one
 * lookup serves a report for a few seconds then, and for longer once the engines are done (per server instance).
 */
const CACHE_MS = { running_engines: 8_000, other: 60_000 };
const cache = new Map<string, { at: number; key: string; value: FirstAnswer[] }>();

/** The first answers for a report that is still building. Owner polls only: the caller checks the token. */
export async function firstAnswers(r: { id: string; status: string; domain: string; brandId: string | null }, now = Date.now()): Promise<FirstAnswer[]> {
  if (!LIVE.has(r.status)) {
    cache.delete(r.id);
    return [];
  }
  const key = `${r.status}:${r.brandId ?? ""}`;
  const hit = cache.get(r.id);
  const ttl = r.status === "running_engines" ? CACHE_MS.running_engines : CACHE_MS.other;
  if (hit && hit.key === key && now - hit.at < ttl) return hit.value;
  const value = await loadFirstAnswers(r);
  cache.delete(r.id);
  cache.set(r.id, { at: now, key, value });
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return value;
}

async function loadFirstAnswers(r: { id: string; domain: string; brandId: string | null }): Promise<FirstAnswer[]> {
  const db = await getDb();
  const [rows, brand] = await Promise.all([
    db
      .select({ engine: schema.engineRuns.engine, question: schema.prompts.text, answerText: schema.engineRuns.answerText })
      .from(schema.engineRuns)
      .innerJoin(schema.prompts, eq(schema.prompts.id, schema.engineRuns.promptId))
      .where(and(eq(schema.engineRuns.reportId, r.id), eq(schema.engineRuns.ok, true), isNotNull(schema.engineRuns.answerText)))
      .orderBy(desc(schema.engineRuns.createdAt))
      .limit(12),
    r.brandId ? db.select({ name: schema.brands.name }).from(schema.brands).where(eq(schema.brands.id, r.brandId)) : Promise.resolve([]),
  ]);
  return pickFirstAnswers(rows, { brand: brand[0]?.name, domain: r.domain, engineName });
}
