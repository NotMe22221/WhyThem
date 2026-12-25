import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { tokenOk } from "@/lib/access";
import { liveSlots } from "@/lib/slots";
import { dollars } from "@/lib/ladder";

/*
 * Personal price holds. When a free check finishes for someone who gave us their email (or when they add it), today's
 * Snapshot and Pro prices are held for them for 48 hours. A price-rise email (lib/nurture) can add one more hold per free
 * check (key "price_rise_hold"), at the prices from just before a rise. Holds live on the free check's report row
 * (reports.config.priceHolds), each created once under its key and never extended or reset. Checkout (app/api/checkout)
 * charges a held price only after checking the teaser's owner token and the hold's expiry on the server.
 */

export const HOLD_MS = 48 * 3600e3;
/** The key of the hold every free check with an email gets. The one price-rise hold uses PRICE_RISE_HOLD (lib/nurture). */
export const CHECK_HOLD = "check";
export type HeldTier = "snapshot" | "pro";
export type PriceHold = { key: string; heldAt: string; expiresAt: string; cents: Record<HeldTier, number> };

const cents = (n: unknown) => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** The holds stored on a report's config (malformed entries dropped). Pure. */
export function holdsOf(config: unknown): PriceHold[] {
  const raw = (config as { priceHolds?: unknown } | null)?.priceHolds;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (h): h is PriceHold =>
      !!h &&
      typeof h.key === "string" &&
      !Number.isNaN(Date.parse(h.heldAt)) &&
      !Number.isNaN(Date.parse(h.expiresAt)) &&
      cents(h.cents?.snapshot) &&
      cents(h.cents?.pro),
  );
}

/** The newest hold that hasn't expired (expiry exclusive), or null. Newer holds never hold a higher price. Pure. */
export function activeHold(config: unknown, now: number): PriceHold | null {
  return (
    holdsOf(config)
      .filter((h) => Date.parse(h.expiresAt) > now && Date.parse(h.heldAt) <= now + 60_000)
      .sort((a, b) => Date.parse(b.heldAt) - Date.parse(a.heldAt))[0] ?? null
  );
}

/** The held price to charge instead of the live one: only for Snapshot or Pro, and only when it's lower. Pure. */
export function heldPriceFor(hold: PriceHold | null, product: string, liveCents: number): number | null {
  if (!hold || (product !== "snapshot" && product !== "pro")) return null;
  const c = hold.cents[product];
  return cents(c) && c < liveCents ? c : null;
}

/** What a hold means at today's prices: for each tier the lower of the held and the live price. Pure. */
export function heldOrLive(hold: PriceHold, live: Record<HeldTier, number>): Record<HeldTier, number> {
  return { snapshot: Math.min(hold.cents.snapshot, live.snapshot), pro: Math.min(hold.cents.pro, live.pro) };
}

export function newHold(key: string, c: Record<HeldTier, number>, now: number): PriceHold {
  return { key, heldAt: new Date(now).toISOString(), expiresAt: new Date(now + HOLD_MS).toISOString(), cents: { snapshot: c.snapshot, pro: c.pro } };
}

/** "Pro Report $49 · Snapshot $9". Pure. */
export const holdPrices = (c: Record<HeldTier, number>) => `Pro Report ${dollars(c.pro)} · Snapshot ${dollars(c.snapshot)}`;

/** "Sunday, December 27 at 3:41pm UTC" (emails can't know the reader's time zone; the page shows local time). Pure. */
export function holdUntilUtc(expiresAt: string) {
  const d = new Date(expiresAt);
  const day = d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).replace(" ", "").toLowerCase();
  return `${day} at ${time} UTC`;
}

type HoldableReport = { id: string; kind: string; status: string; email: string | null; agencyId: string | null; whiteLabel: unknown; config: unknown };

/** Free checks that can carry a hold: finished, with an email, WhyThem's own (white-label and agency checks never show our prices). */
export const holdable = (r: HoldableReport) => r.kind === "teaser" && r.status === "complete" && !!r.email && !r.agencyId && !r.whiteLabel;

/**
 * Store `hold` on the report unless one with the same key is there already (one UPDATE, so parallel calls store one).
 * Returns the hold stored under that key: the new one, or the one that was already there.
 */
export async function addHold(reportId: string, hold: PriceHold): Promise<PriceHold | null> {
  const db = await getDb();
  const R = schema.reports;
  const list = sql`coalesce(${R.config}->'priceHolds', '[]'::jsonb)`;
  await db
    .update(R)
    .set({ config: sql`jsonb_set(coalesce(${R.config}, '{}'::jsonb), '{priceHolds}', ${list} || ${JSON.stringify([hold])}::jsonb)` })
    .where(and(eq(R.id, reportId), sql`not (${list} @> ${JSON.stringify([{ key: hold.key }])}::jsonb)`));
  const [r] = await db.select({ config: R.config }).from(R).where(eq(R.id, reportId));
  return holdsOf(r?.config).find((h) => h.key === hold.key) ?? null;
}

/**
 * The free-check hold: today's live Snapshot and Pro prices for 48 hours, created once per free check. Calling it again
 * (a reload, a second email) returns the stored hold unchanged, expired or not.
 */
export async function ensureCheckHold(r: HoldableReport, now = Date.now()): Promise<PriceHold | null> {
  if (!holdable(r)) return null;
  const existing = holdsOf(r.config).find((h) => h.key === CHECK_HOLD);
  if (existing) return existing;
  const live = await liveSlots();
  return addHold(r.id, newHold(CHECK_HOLD, { snapshot: live.snapshot.priceCents, pro: live.pro.priceCents }, now));
}

/**
 * The active hold of the free check a checkout came from, verified on the server: the teaser's owner token must match,
 * it must be WhyThem's own free check for the same website, and the hold must not have expired. Never trusts the client.
 */
export async function verifiedHold(x: { teaserId?: string | null; teaserToken?: string | null; domain?: string | null }, now = Date.now()): Promise<PriceHold | null> {
  if (!x.teaserId || !x.teaserToken) return null;
  if (!/^[0-9a-f-]{36}$/i.test(x.teaserId)) return null;
  const db = await getDb();
  const [t] = await db.select().from(schema.reports).where(eq(schema.reports.id, x.teaserId));
  if (!t || t.kind !== "teaser" || !tokenOk(t.accessToken, x.teaserToken) || t.agencyId || t.whiteLabel) return null;
  if (x.domain && t.domain !== x.domain) return null;
  return activeHold(t.config, now);
}
