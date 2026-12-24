import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, friendReferralsOn } from "@/lib/env";
import { FRIEND_COOKIE, FRIEND_RE } from "@/lib/friend-referral";
import { track } from "@/lib/reports";

/**
 * A friend's invite link (whythem.dev/invite/<code>): remember the code for 30 days in wt_friend, then go to the
 * home page. The discount itself is decided at checkout (first purchase only, never a self-referral).
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/invite/[code]">) {
  const { code: raw } = await ctx.params;
  const code = raw.toLowerCase();
  const res = NextResponse.redirect(new URL("/?invited=1", appUrl || req.nextUrl.origin), 302);
  res.headers.set("X-Robots-Tag", "noindex");
  if (!FRIEND_RE.test(code) || !friendReferralsOn()) return res;
  const db = await getDb();
  const [c] = await db.select({ id: schema.customers.id }).from(schema.customers).where(eq(schema.customers.refCode, code)).limit(1);
  if (!c) return res;
  res.cookies.set(FRIEND_COOKIE, code, { maxAge: 30 * 86400, path: "/", sameSite: "lax", secure: req.nextUrl.protocol === "https:" || appUrl.startsWith("https:"), httpOnly: true });
  await track("friend_invite_opened", {}).catch(() => {});
  return res;
}
