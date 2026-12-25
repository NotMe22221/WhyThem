import { NextRequest } from "next/server";
import { z } from "zod";
import { FRIEND_COOKIE, friendQuote } from "@/lib/friend-referral";
import { liveSlots, recentSlots } from "@/lib/slots";
import { honouredPriceCents } from "@/lib/money";
import { shownPriceCents } from "@/lib/price-token";
import { normalizeDomain } from "@/lib/domains";
import { rateLimit } from "@/lib/reports";
import { clientKey } from "@/lib/guards";
import { heldPriceFor, verifiedHold } from "@/lib/price-hold";

const Body = z.object({
  email: z.string().max(320),
  domain: z.string().max(200),
  tier: z.string().max(20),
  dfy: z.boolean().optional(),
  upgrade: z.boolean().optional(),
  priceToken: z.string().max(300).optional(),
  teaserId: z.string().max(64).optional(),
  teaserToken: z.string().max(200).optional(),
});

/**
 * POST /api/checkout/quote { email, domain, tier }: the friend discount this checkout would get, or null with a
 * coarse reason ("ok" | "off" | "no_code" | "tier" | "not_eligible"). Priced exactly as POST /api/checkout prices the Stripe session (same honoured base price, same rules), so
 * the total on the page always equals what Stripe charges.
 */
export async function POST(req: NextRequest) {
  const code = req.cookies.get(FRIEND_COOKIE)?.value;
  if (!code) return Response.json({ discountCents: null, reason: "no_code", note: null });
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ discountCents: null, reason: "invalid", note: null }, { status: 400 });
  if (!(await rateLimit(`quote:${clientKey(req)}`, 40, 10 * 60_000))) return Response.json({ discountCents: null, reason: "rate_limited", note: null }, { status: 429 });
  const tier = p.data.tier;
  const product = p.data.dfy && tier === "pro" ? "dfy" : tier;
  if (product !== "snapshot" && product !== "pro") return Response.json({ discountCents: null, reason: "tier", note: null });
  const [slots, recent] = await Promise.all([liveSlots(), recentSlots()]);
  const honoured = honouredPriceCents(shownPriceCents(p.data.priceToken, product), recent[product].priceCents, slots[product].priceCents);
  // Same held price as POST /api/checkout (upgrades never quote here: their discount is the Snapshot credit).
  const hold = p.data.upgrade ? null : await verifiedHold({ teaserId: p.data.teaserId, teaserToken: p.data.teaserToken, domain: normalizeDomain(p.data.domain) ?? p.data.domain });
  const baseCents = heldPriceFor(hold, product, honoured) ?? honoured;
  const q = await friendQuote({ code, email: p.data.email, domain: normalizeDomain(p.data.domain) ?? p.data.domain, tier, dfy: !!p.data.dfy, upgrade: !!p.data.upgrade, baseCents });
  // Only the coarse reason leaves the server (see publicFriendReason): the precise one would tell anyone holding an
  // invite cookie whether an email has bought from us, or which sites the referrer checked.
  return Response.json({ discountCents: q.discountCents, reason: q.publicReason, note: q.note });
}
