import "server-only";
import crypto from "node:crypto";
import { and, asc, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { hashToken } from "@/lib/session";
import { brandByDomain, brandLogo, brandPrimaryColor } from "@/lib/contextdev";
import { isFreeMailDomain } from "@/lib/freemail";

export { isFreeMailDomain };

/**
 * Agency sign-in links.
 *
 * A link is a one-time token stored hashed in magic_links. Opening it (GET) only shows a confirm page, so mail scanners
 * that pre-open links don't use it up; it is used up by the button (POST / server action), atomically, so two clicks
 * can't both sign in. A link can carry a payload: { kind: "trial", domain } creates the free-trial agency on first use,
 * so a trial account only ever exists for someone who proved they read that inbox.
 */
export const SIGNIN_TTL_MS = 30 * 60 * 1000;
export const WELCOME_TTL_MS = 24 * 36e5;
export const TRIAL_TTL_MS = 24 * 36e5;

export const TRIALS_PER_DAY = 25; // cost control: each trial can run one Snapshot

/** Trials activated in the last 24 hours. */
export async function trialsToday() {
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.events)
    .where(and(eq(schema.events.name, "agency_trial"), gt(schema.events.createdAt, new Date(Date.now() - 864e5))));
  return n;
}

const ACRONYMS = new Set(["seo", "sem", "ppc", "pr", "ai", "ux", "ui", "hq", "b2b", "cro", "smm", "gtm", "geo", "aeo"]);
// Words agency names often end with ("brightpixelseo" -> "Brightpixel SEO"). Longest first so "marketing" beats "ing".
const SUFFIXES = ["marketing", "consulting", "solutions", "creative", "partners", "digital", "studios", "agency", "studio", "design", "growth", "media", "group", "labs", "lab", "web", "seo", "sem", "ppc", "hq", "pr", "co"];

/**
 * A readable fallback agency name from its domain, used when the brand lookup has no name:
 * "brightpixelseo.com" -> "Brightpixel SEO", "north-star-digital.co.uk" -> "North Star Digital". The agency confirms or
 * edits it in the dashboard's setup card before its first report.
 */
export function agencyNameFromDomain(domain: string): string {
  const label = domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[./]/)[0] ?? "";
  const words: string[] = [];
  for (const part of label.split(/[-_]+/).filter(Boolean)) {
    const tail: string[] = [];
    let rest = part;
    // Peel at most two known endings, keeping at least 3 letters in front ("seo" alone stays "SEO").
    for (let i = 0; i < 2; i++) {
      const suf = SUFFIXES.find((x) => rest.length - x.length >= 3 && rest.endsWith(x));
      if (!suf) break;
      tail.unshift(suf);
      rest = rest.slice(0, -suf.length);
    }
    words.push(rest, ...tail);
  }
  const name = words.map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
  return name || domain;
}

export type LinkPayload = { kind: "trial"; domain: string };

export async function createAgencyLink(args: { email: string; agencyId?: string | null; payload?: LinkPayload; ttlMs: number }) {
  const db = await getDb();
  const token = crypto.randomBytes(24).toString("base64url");
  await db.insert(schema.magicLinks).values({
    email: `${args.email.trim().toLowerCase()}|${args.agencyId ?? ""}`,
    tokenHash: hashToken(token),
    payload: args.payload ?? null,
    expiresAt: new Date(Date.now() + args.ttlMs),
  });
  return `${appUrl}/agency/signin?token=${token}`;
}

/** Read a link without using it (for the confirm page). */
export async function peekAgencyLink(token: string) {
  if (!token || token.length > 200) return null;
  const db = await getDb();
  const [link] = await db
    .select()
    .from(schema.magicLinks)
    .where(and(eq(schema.magicLinks.tokenHash, hashToken(token)), isNull(schema.magicLinks.usedAt), gt(schema.magicLinks.expiresAt, new Date())));
  if (!link) return null;
  const [email, agencyId] = link.email.split("|");
  return { email, agencyId: agencyId || null, payload: (link.payload as LinkPayload | null) ?? null };
}

export type ConsumeResult = { ok: true; agencyId: string; trial: boolean } | { ok: false; reason: "expired" | "taken" | "capacity" };

/** Use a link up (exactly once, even with parallel requests) and return the agency to sign in to. */
export async function consumeAgencyLink(token: string, opts: { trialAllowed?: () => Promise<boolean> } = {}): Promise<ConsumeResult> {
  if (!token || token.length > 200) return { ok: false, reason: "expired" };
  const db = await getDb();
  const [link] = await db
    .update(schema.magicLinks)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.magicLinks.tokenHash, hashToken(token)), isNull(schema.magicLinks.usedAt), gt(schema.magicLinks.expiresAt, new Date())))
    .returning();
  if (!link) return { ok: false, reason: "expired" };
  const [email, agencyId] = link.email.split("|");
  const payload = link.payload as LinkPayload | null;
  if (payload?.kind === "trial") {
    if (opts.trialAllowed && !(await opts.trialAllowed())) {
      // Give the link back so it still works tomorrow.
      await db.update(schema.magicLinks).set({ usedAt: null }).where(eq(schema.magicLinks.id, link.id));
      return { ok: false, reason: "capacity" };
    }
    const created = await createTrialAgencyFor(email, payload.domain);
    return created ? { ok: true, agencyId: created, trial: true } : { ok: false, reason: "taken" };
  }
  return agencyId ? { ok: true, agencyId, trial: false } : { ok: false, reason: "expired" };
}

/** Free trial: an agency with 1 white-label Snapshot and 5 quick checks. Null if the domain already has an account. */
async function createTrialAgencyFor(email: string, domain: string): Promise<string | null> {
  const db = await getDb();
  const [existing] = await db.select({ id: schema.agencies.id }).from(schema.agencies).where(eq(schema.agencies.domain, domain)).limit(1);
  if (existing) return null;
  const e = email.toLowerCase();
  await db.insert(schema.customers).values({ email: e, source: "agency_trial" }).onConflictDoNothing({ target: schema.customers.email });
  const [customer] = await db.select({ id: schema.customers.id }).from(schema.customers).where(eq(schema.customers.email, e));
  const brand = await brandByDomain(domain).catch(() => null);
  const [agency] = await db
    .insert(schema.agencies)
    .values({
      customerId: customer?.id ?? null,
      agencyName: brand?.name?.trim() || agencyNameFromDomain(domain),
      domain,
      logoUrl: brandLogo(brand) ?? null,
      primaryColor: brandPrimaryColor(brand) ?? "#111827",
      contactEmail: e,
      creditsSnapshot: 1,
      creditsPro: 0,
      creditsTeaser: 5,
    })
    .returning({ id: schema.agencies.id });
  await db.insert(schema.events).values({ name: "agency_trial", props: { domain } });
  return agency.id;
}

/**
 * Agencies this email may sign in to, through verified routes only: the agency's own customer (the email it was created
 * with, proven by the trial confirm link or the Stripe checkout), or anyone who paid for a pack that went to that agency
 * (e.g. a colleague who topped it up). NOT the editable "Contact email": that is free text shown on reports, never
 * verified, so it must not grant dashboard access. The agency the email owns comes first, oldest first; at most 5.
 */
export async function agenciesForEmail(email: string): Promise<string[]> {
  const e = email.trim().toLowerCase();
  if (!e) return [];
  const db = await getDb();
  const A = schema.agencies;
  const owner = sql<boolean>`coalesce(${schema.customers.email} = ${e}, false)`; // customer emails are stored lowercase
  const rows = await db
    .select({ id: A.id })
    .from(A)
    .leftJoin(schema.customers, eq(schema.customers.id, A.customerId))
    .where(
      or(
        eq(schema.customers.email, e),
        sql`exists (select 1 from ${schema.orders} o join ${schema.customers} c on c.id = o.customer_id where o.agency_id = ${A.id} and lower(c.email) = ${e} and o.status in ('paid', 'partially_refunded'))`,
      ),
    )
    .orderBy(desc(owner), asc(A.createdAt))
    .limit(5);
  return rows.map((r) => r.id);
}

/**
 * First-run branding: an agency confirms its name, logo/booking link and colour once, before its first report
 * (whiteLabel is copied onto each report when it's created, so a report run on the default branding keeps it).
 * Stored as an event (no schema change). Agencies that already ran a report count as set up.
 */
export async function brandSetupDone(agencyId: string): Promise<boolean> {
  const db = await getDb();
  const [confirmed] = await db
    .select({ id: schema.events.id })
    .from(schema.events)
    .where(and(eq(schema.events.name, "agency_brand_confirmed"), sql`${schema.events.props}->>'agencyId' = ${agencyId}`))
    .limit(1);
  if (confirmed) return true;
  const [report] = await db.select({ id: schema.reports.id }).from(schema.reports).where(eq(schema.reports.agencyId, agencyId)).limit(1);
  return !!report;
}

export async function markBrandConfirmed(agencyId: string) {
  const db = await getDb();
  await db.insert(schema.events).values({ name: "agency_brand_confirmed", props: { agencyId } });
}
