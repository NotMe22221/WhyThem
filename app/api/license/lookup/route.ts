import { NextRequest } from "next/server";
import { z } from "zod";
import { clientKey } from "@/lib/guards";
import { LICENSE_ERRORS, licenseRateOk, licenseView, normalizeLicenseKey } from "@/lib/licenses";

const Body = z.object({ key: z.string().max(80) });

/**
 * POST /api/license/lookup { key }: what a license key is worth right now (tier, reports left of total, the websites
 * and dates it was used on). The key travels in the body only, never in a URL. Rate-limited per caller and per key
 * prefix. Shows no emails and no report links: holding a key runs reports, it doesn't open other people's.
 */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  const key = p.success ? normalizeLicenseKey(p.data.key) : null;
  if (!key) return Response.json({ error: LICENSE_ERRORS.invalid, code: "license_invalid" }, { status: 400 });
  if (!(await licenseRateOk(clientKey(req), key))) return Response.json({ error: LICENSE_ERRORS.limited, code: "rate_limited" }, { status: 429 });
  const view = await licenseView(key);
  if (!view) return Response.json({ error: LICENSE_ERRORS.unknown, code: "license_unknown" }, { status: 404 });
  return Response.json({ key, license: view }, { headers: { "cache-control": "no-store" } });
}
