import { NextRequest, NextResponse } from "next/server";

/**
 * Old-style magic-link landing (links emailed by lib/fulfill.ts). Opening a link must never use it up: corporate mail
 * scanners open links before the person does. So this only forwards to the confirm page, which uses the token when
 * the person presses the button.
 */
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const url = new URL(token ? `/agency/signin?token=${encodeURIComponent(token)}` : "/agency/signin?expired=1", req.url);
  return NextResponse.redirect(url, { headers: { "referrer-policy": "no-referrer", "cache-control": "no-store" } });
}
