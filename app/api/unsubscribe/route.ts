import { NextRequest } from "next/server";
import { getDb, schema } from "@/lib/db";
import { verify } from "@/lib/session";
import { track } from "@/lib/reports";

function emailFrom(u: string | null) {
  if (!u) return null;
  try {
    const v = verify(Buffer.from(u, "base64url").toString());
    return v?.startsWith("unsub:") ? v.slice(6) : null;
  } catch {
    return null;
  }
}

const page = (body: string, status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribe · WhyThem</title></head><body style="font-family:system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#14161a;line-height:1.5">${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8" } },
  );

/** Shows a confirm button (so link scanners can't unsubscribe people by just fetching the URL). */
export async function GET(req: NextRequest) {
  const u = req.nextUrl.searchParams.get("u");
  if (!emailFrom(u)) return page("<h1>Link not valid</h1><p>This unsubscribe link is broken or expired. Reply to any email from us and we'll remove you.</p>", 400);
  return page(
    `<h1>Unsubscribe from WhyThem follow-ups?</h1><p>You'll still get the reports you paid for.</p><form method="post"><input type="hidden" name="u" value="${u!.replace(/[^A-Za-z0-9_-]/g, "")}"><button style="font:inherit;padding:10px 18px;border-radius:10px;border:0;background:#14161a;color:#fff;cursor:pointer">Unsubscribe</button></form>`,
  );
}

/** Confirm button and RFC 8058 one-click ("List-Unsubscribe=One-Click") both land here. */
export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  const u = (form?.get("u") as string | null) ?? req.nextUrl.searchParams.get("u");
  const email = emailFrom(u);
  if (!email) return page("<h1>Link not valid</h1><p>Reply to any email from us and we'll remove you.</p>", 400);
  const db = await getDb();
  await db.insert(schema.emailOptouts).values({ email }).onConflictDoNothing();
  await track("email_unsubscribed", { toDomain: email.split("@")[1] ?? "" });
  return page("<h1>You're unsubscribed</h1><p>You won't get any more follow-up emails from WhyThem. Reports you paid for still work.</p>");
}
