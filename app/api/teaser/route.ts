import { NextRequest } from "next/server";
import { clientKey } from "@/lib/guards";
import { backUrl, startTeaser, teaserInputFromForm } from "@/lib/teaser";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const type = req.headers.get("content-type") ?? "";
  const isForm = type.startsWith("application/x-www-form-urlencoded") || type.startsWith("multipart/form-data");

  if (!isForm) {
    const r = await startTeaser(await req.json().catch(() => null), clientKey(req));
    if (!r.ok) return Response.json({ error: r.error, code: r.code }, { status: r.status });
    return Response.json({ id: r.id, token: r.token, ...(r.reused ? { reused: true } : {}) });
  }

  // Native form post: the visitor submitted before React loaded (slow phone, blocked script). Same rules, then a
  // 303 to the result, or back to the form with the error and their input.
  const origin = req.nextUrl.origin;
  const from = req.headers.get("origin");
  // Browsers send Origin on POST: refuse cross-site form posts (the JSON path is protected by CORS preflight).
  if (from && from !== origin) return new Response("Forbidden", { status: 403 });
  const input = teaserInputFromForm(await req.formData().catch(() => new FormData()));
  const r = await startTeaser(input, clientKey(req));
  const to = r.ok ? `/t/${r.id}?t=${encodeURIComponent(r.token)}` : backUrl(req.headers.get("referer"), origin, r.code, input.domain, input.source);
  return new Response(null, { status: 303, headers: { location: to } });
}
