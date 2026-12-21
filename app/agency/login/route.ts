import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { hashToken, setAgencySession } from "@/lib/session";

/** Magic-link landing: verify the one-time token, set the agency cookie, go to the dashboard. */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const fail = NextResponse.redirect(new URL("/agency/signin?expired=1", req.url));
  if (!token) return fail;
  const db = await getDb();
  const [link] = await db
    .select()
    .from(schema.magicLinks)
    .where(and(eq(schema.magicLinks.tokenHash, hashToken(token)), isNull(schema.magicLinks.usedAt), gt(schema.magicLinks.expiresAt, new Date())));
  if (!link) return fail;
  await db.update(schema.magicLinks).set({ usedAt: new Date() }).where(eq(schema.magicLinks.id, link.id));
  const agencyId = link.email.split("|")[1];
  await setAgencySession(agencyId);
  return NextResponse.redirect(new URL("/agency", req.url));
}
