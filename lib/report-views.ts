import "server-only";
/**
 * Client-view tracking for agency reports. The agency dashboard hands out /v/<id>?s=<shareToken> links; opening one
 * records a "report_viewed" event (people only: no link-preview bots, no HEAD probes, no repeat within 30 minutes from
 * the same network) and then redirects to the read-only report. The first real view emails the agency once.
 *
 * Privacy: the IP address is never stored. Each view keeps a keyed hash of (report, IP), which can only be compared
 * with other views of the same report, so it can't be used to follow a visitor across reports.
 */
import crypto from "node:crypto";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export const VIEW_EVENT = "report_viewed";
export const VIEW_NOTICE_EVENT = "report_view_notified";
/** The same visitor (network) re-opening the link within this window is one view. */
export const VIEW_DEDUPE_MS = 30 * 60e3;

/**
 * Link unfurlers, crawlers, scripts, HTTP libraries, Office link checks and headless browsers: never count as a client
 * opening the report. A superset of the plan's list.
 */
export const BOT_UA =
  /bot|crawl|spider|preview|slack|facebookexternalhit|whatsapp|linkedin|telegram|discord|skype|curl|python|headless|ms-office|microsoft office|existence discovery|bingpreview|wget|node-fetch|axios|go-http-client|java\/|okhttp|httpclient|scanner/i;

/** True when this request must not count as a view: a HEAD probe, no user agent, or a known bot/unfurler. Pure. */
export function isBotRequest(method: string, ua: string | null | undefined) {
  if (method.toUpperCase() !== "GET") return true;
  if (!ua || !ua.trim()) return true;
  return BOT_UA.test(ua);
}

/** The client's IP from the platform's forwarding headers (first hop). Pure. */
export function clientIp(h: { get(name: string): string | null }) {
  return (h.get("x-forwarded-for")?.split(",")[0] ?? h.get("x-real-ip") ?? "").trim() || "unknown";
}

function viewKey() {
  // A server-side key so the hash can't be reversed by trying every IPv4 address. Any stable secret works.
  return process.env.SESSION_SECRET || process.env.STRIPE_WEBHOOK_SECRET || process.env.ADMIN_PASSWORD || "whythem-report-views";
}

/** Keyed hash of (report, IP): equal for repeat visits to one report, unlinkable across reports. Pure. */
export function viewerHash(reportId: string, ip: string, key = viewKey()) {
  return crypto.createHmac("sha256", key).update(`${reportId}|${ip}`).digest("base64url").slice(0, 22);
}

/** Only these get a tracked link: the agency hands a finished report to its client. */
export type ViewedReport = { id: string; agencyId: string | null; kind: string };

export type RecordResult = { recorded: boolean; first: boolean; reason?: "bot" | "not_agency" | "repeat" };

const rowsOf = <T>(r: unknown) => (Array.isArray(r) ? r : ((r as { rows?: unknown[] }).rows ?? [])) as T[];

/** rate_limits keys (its primary key is what makes the claims below safe under concurrency, with no migration). */
export const seenKey = (reportId: string, ipHash: string) => `view-seen:${reportId}:${ipHash}`;
export const noticeKey = (reportId: string) => `view-notice:${reportId}`;

/**
 * Record one client view, unless it's a bot or the same visitor within 30 minutes. The dedupe is a claim on a
 * rate_limits row keyed by (report, visitor): the insert, or the update once 30 minutes have passed, returns a row for
 * exactly one of any number of parallel requests (the primary key serialises them; a NOT EXISTS check alone would let
 * two READ COMMITTED transactions both pass). The events check stays as a backstop in case rate_limits is pruned.
 * `first` is true when this is the report's first recorded view (informational: the notice has its own claim).
 */
export async function recordView(r: ViewedReport, req: { method: string; ua: string | null; ip: string; now?: Date }): Promise<RecordResult> {
  if (!r.agencyId) return { recorded: false, first: false, reason: "not_agency" };
  if (isBotRequest(req.method, req.ua)) return { recorded: false, first: false, reason: "bot" };
  const now = req.now ?? new Date();
  const ipHash = viewerHash(r.id, req.ip);
  const since = new Date(now.getTime() - VIEW_DEDUPE_MS);
  const props = JSON.stringify({ agencyId: r.agencyId, kind: r.kind, ipHash });
  const db = await getDb();
  const claim = await db.execute(sql`
    insert into rate_limits (key, count, window_start) values (${seenKey(r.id, ipHash)}, 1, ${now})
    on conflict (key) do update set count = rate_limits.count + 1, window_start = excluded.window_start
      where rate_limits.window_start <= ${since}
    returning key
  `);
  if (!rowsOf(claim).length) return { recorded: false, first: false, reason: "repeat" };
  const res = await db.execute(sql`
    insert into events (name, report_id, props, created_at)
    select ${VIEW_EVENT}, ${r.id}, ${props}::jsonb, ${now}
    where not exists (
      select 1 from events
      where name = ${VIEW_EVENT} and report_id = ${r.id} and props->>'ipHash' = ${ipHash} and created_at > ${since}
    )
    returning id
  `);
  if (!rowsOf(res).length) return { recorded: false, first: false, reason: "repeat" };
  const [c] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.events)
    .where(and(eq(schema.events.name, VIEW_EVENT), eq(schema.events.reportId, r.id)));
  return { recorded: true, first: (c?.n ?? 0) === 1 };
}

/**
 * Claim the right to send the "opened your report" email: true for exactly one caller per report (so never more than
 * one a day), even with parallel first views. The claim is a rate_limits row (primary key: one insert wins); a
 * report_view_notified event records that we told the agency and is checked too, as a backstop in case rate_limits is
 * pruned. releaseViewNotice undoes both when the email couldn't go out, so a later view can try again.
 */
export async function claimViewNotice(reportId: string, now = new Date()): Promise<boolean> {
  const db = await getDb();
  const claim = await db.execute(sql`
    insert into rate_limits (key, count, window_start) values (${noticeKey(reportId)}, 1, ${now})
    on conflict (key) do nothing
    returning key
  `);
  if (!rowsOf(claim).length) return false;
  const res = await db.execute(sql`
    insert into events (name, report_id, props, created_at)
    select ${VIEW_NOTICE_EVENT}, ${reportId}, '{}'::jsonb, ${now}
    where not exists (select 1 from events where name = ${VIEW_NOTICE_EVENT} and report_id = ${reportId})
    returning id
  `);
  return rowsOf(res).length > 0;
}

/** Give the notice claim back (the email wasn't sent), so the next view of the report can try again. */
export async function releaseViewNotice(reportId: string) {
  const db = await getDb();
  await db.execute(sql`delete from events where name = ${VIEW_NOTICE_EVENT} and report_id = ${reportId}`);
  await db.execute(sql`delete from rate_limits where key = ${noticeKey(reportId)}`);
}

/**
 * Can a marketing email reach this address right now? The same conditions sendMarketing checks before sending, so we
 * don't use up the once-per-report notice on an email that would be skipped.
 */
async function canEmail(to: string) {
  const { isOptedOut } = await import("@/lib/email");
  const { POSTAL_ADDRESS } = await import("@/lib/site");
  const { signingReady } = await import("@/lib/session");
  return !!POSTAL_ADDRESS && signingReady() && !(await isOptedOut(to));
}

export type ViewStats = { n: number; last: Date | null };

/** View counts and the latest view for a set of reports. */
export async function viewStats(reportIds: string[]): Promise<Map<string, ViewStats>> {
  const out = new Map<string, ViewStats>();
  if (!reportIds.length) return out;
  const db = await getDb();
  const E = schema.events;
  const rows = await db
    .select({ id: E.reportId, n: sql<number>`count(*)::int`, last: sql<string | Date>`max(${E.createdAt})` })
    .from(E)
    .where(and(eq(E.name, VIEW_EVENT), inArray(E.reportId, reportIds)))
    .groupBy(E.reportId);
  for (const r of rows) if (r.id) out.set(r.id, { n: Number(r.n), last: r.last ? new Date(r.last) : null });
  return out;
}

/** Views since a moment (e.g. for "new since your last visit"). */
export async function viewsSince(reportIds: string[], since: Date) {
  if (!reportIds.length) return 0;
  const db = await getDb();
  const E = schema.events;
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(E)
    .where(and(eq(E.name, VIEW_EVENT), inArray(E.reportId, reportIds), gt(E.createdAt, since)));
  return r?.n ?? 0;
}

const day = (d: Date, now: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC", ...(d.getUTCFullYear() !== now.getUTCFullYear() ? { year: "numeric" } : {}) });

/** "Viewed 3× · last Dec 27" or "Not opened yet". Pure. */
export function viewLabel(v: ViewStats | undefined, now = new Date()) {
  if (!v || v.n <= 0) return "Not opened yet";
  return `Viewed ${v.n}×${v.last ? ` · last ${day(v.last, now)}` : ""}`;
}

/** "Dec 27, 14:05 UTC". Pure. */
export function viewTime(d: Date) {
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${date}, ${time} UTC`;
}

/** The agency email for a client's first view. Pure. */
export function viewNoticeEmail(o: { domain: string; brand?: string | null; kind: string; at: Date; dashboardUrl: string }) {
  const what = o.kind === "teaser" ? "quick check" : o.kind === "pro" ? "Pro report" : "Snapshot";
  const squash = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  // "acme.com (Acme Corp)", but not "acme-demo.io (Acme-demo)": the brand adds nothing when it's the domain's name.
  const same = !o.brand || squash(o.brand) === squash(o.domain.split(".")[0]) || squash(o.brand) === squash(o.domain);
  const who = same ? o.domain : `${o.domain} (${o.brand})`;
  return {
    subject: `${o.domain} opened your report`,
    text: [
      `${who} opened your report (${what}) at ${viewTime(o.at)}.`,
      "",
      "A good moment to follow up while it's fresh.",
      "",
      `Your dashboard: ${o.dashboardUrl}`,
      "",
      "We count a view when someone opens the client link in a browser. Link previews from Slack, LinkedIn, WhatsApp and similar apps, and repeat opens within 30 minutes, don't count. Some email security scanners open links like a browser, so a view right after you send can occasionally be one.",
    ].join("\n"),
  };
}

/** The tracked client link for a report: /v/<id>?s=<shareToken>. */
export function clientViewUrl(base: string, id: string, shareToken: string) {
  return `${base}/v/${id}?s=${encodeURIComponent(shareToken)}`;
}

/**
 * Email the agency that its client opened the report: once per report (claimViewNotice), to the agency's contact
 * address, through sendMarketing (so unsubscribes and the postal footer apply). Called for every recorded view: until
 * one email has actually gone out (not opted out, footer and signing configured, send succeeded), the next view tries
 * again. Never throws.
 */
export async function notifyAgencyOfView(r: ViewedReport & { domain: string; metrics?: unknown }, at = new Date()): Promise<boolean> {
  if (!r.agencyId) return false;
  try {
    const db = await getDb();
    const [a] = await db
      .select({ contactEmail: schema.agencies.contactEmail, customerEmail: schema.customers.email })
      .from(schema.agencies)
      .leftJoin(schema.customers, eq(schema.customers.id, schema.agencies.customerId))
      .where(eq(schema.agencies.id, r.agencyId));
    const to = a?.contactEmail || a?.customerEmail;
    if (!to) return false;
    if (!(await canEmail(to))) return false;
    if (!(await claimViewNotice(r.id, at))) return false;
    let sent = false;
    try {
      const { sendMarketing } = await import("@/lib/email");
      const { appUrl } = await import("@/lib/env");
      const brand = (r.metrics as { site?: { brandName?: string } } | null | undefined)?.site?.brandName ?? null;
      const mail = viewNoticeEmail({ domain: r.domain, brand, kind: r.kind, at, dashboardUrl: `${appUrl}/agency#reports` });
      sent = await sendMarketing(to, mail.subject, mail.text);
    } finally {
      if (!sent) await releaseViewNotice(r.id).catch((e) => console.error("[views] could not release notice", e));
    }
    return sent;
  } catch (e) {
    console.error("[views] notice failed", e);
    return false;
  }
}
