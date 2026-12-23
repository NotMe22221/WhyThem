import "server-only";
import { sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";

/** Expand an IPv6 address to 8 groups ("2001:db8::1" -> 2001:0db8:0:0:0:0:0:1 style groups). */
function expandIpv6(ip: string) {
  const [head, tail] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const fill = tail !== undefined ? Array(Math.max(0, 8 - h.length - t.length)).fill("0") : [];
  return [...h, ...fill, ...t].map((g) => g.toLowerCase().replace(/^0+(?=.)/, ""));
}

/**
 * Rate-limit key for the caller. IPv4: the address. IPv6: its /64 network, because one connection
 * usually gets a whole /64 and could otherwise rotate through endless addresses.
 * Vercel sets x-forwarded-for itself, so it can't be spoofed by the client.
 */
export function clientKey(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!ip.includes(":") || ip.includes(".")) return ip;
  return `${expandIpv6(ip).slice(0, 4).join(":")}::/64`;
}

let cached: { at: number; usd: number } | null = null;

/** AI spend in the last 24 hours on work nobody has paid for (free checks, unpaid drafts, trials). Cached for a minute. */
export async function unpaidSpendLast24h() {
  if (cached && Date.now() - cached.at < 60_000) return cached.usd;
  const db = await getDb();
  const rows = await db.execute(sql`
    select coalesce(sum(c.cost_usd), 0)::float as usd
    from cost_ledger c
    left join reports r on r.id = c.report_id
    where c.created_at > now() - interval '24 hours'
      and c.order_id is null
      and (c.report_id is null or r.order_id is null)`);
  const first = (Array.isArray(rows) ? rows[0] : (rows as { rows?: unknown[] }).rows?.[0]) as { usd?: number | string } | undefined;
  const usd = Number(first?.usd ?? 0);
  cached = { at: Date.now(), usd };
  return usd;
}

/** True when free usage should pause for the day (paid reports are never affected). */
export async function freeSpendCapReached() {
  try {
    return (await unpaidSpendLast24h()) >= env.DAILY_SPEND_CAP_USD;
  } catch (e) {
    console.error("[guards] spend check failed", e);
    return false;
  }
}

export const AT_CAPACITY = "We're at capacity for free checks today. Please try again tomorrow, or get the full report now.";
