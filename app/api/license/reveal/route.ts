import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { clientKey } from "@/lib/guards";
import { rateLimit } from "@/lib/reports";
import { dropSealedWhenDelivered, openKey, revealTokenHash } from "@/lib/licenses";
import { LICENSES, isLicenseId } from "@/lib/pipeline/presets";
import { reconcileOrder } from "@/lib/reconcile";

const Body = z.object({ o: z.string().uuid(), rt: z.string().min(10).max(100) });
const PAID = ["paid", "partially_refunded", "dev_unpaid"];
const WAITING = ["pending", "processing", "superseded"];

/**
 * POST /api/license/reveal { o, rt }: the page Stripe returns to after a license purchase shows the key ONCE. The
 * reveal token (in the success URL; its hash was stored at checkout) proves it's the buyer's page. The first reveal
 * marks it shown (never shown again here); the sealed copy is deleted once the key has been shown AND emailed. { pending: true } while the payment is still being
 * recorded (the webhook can land a few seconds after the redirect).
 */
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ error: "This link isn't valid." }, { status: 400 });
  if (!(await rateLimit(`lic:reveal:${clientKey(req)}`, 60, 10 * 60_000))) return Response.json({ error: "Too many tries. Please wait a few minutes." }, { status: 429 });
  const db = await getDb();
  const O = schema.orders;
  const [order] = await db.select().from(O).where(eq(O.id, p.data.o));
  const meta = (order?.metadata ?? {}) as { licenseRevealHash?: string; licenseSealed?: string; licenseRevealedAt?: string; licenseEmailedAt?: string; email?: string };
  const a = Buffer.from(meta.licenseRevealHash ?? "");
  const b = Buffer.from(revealTokenHash(p.data.rt));
  if (!order || !isLicenseId(order.tier) || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return Response.json({ error: "This link isn't valid." }, { status: 404 });
  const product = LICENSES[order.tier];
  const base = { tier: product.tier, total: product.reports, label: product.label, email: meta.email ?? null };
  if (WAITING.includes(order.status) && (await reconcileOrder(order))) {
    // Stripe says it's paid but the webhook hasn't arrived: fulfilled now; the next poll reveals the key.
    return Response.json({ pending: true, ...base });
  }
  if (WAITING.includes(order.status)) return Response.json({ pending: true, ...base });
  if (!PAID.includes(order.status)) return Response.json({ error: "This license was refunded or its payment didn't go through." }, { status: 409 });
  const [lic] = await db.select().from(schema.licenses).where(eq(schema.licenses.orderId, order.id));
  if (!lic) return Response.json({ pending: true, ...base });
  const done = { ...base, email: lic.email ?? base.email, last4: lic.keyLast4, remaining: lic.remaining, status: lic.status, emailed: !!meta.licenseEmailedAt };
  if (meta.licenseRevealedAt || !meta.licenseSealed) return Response.json({ shown: true, ...done });
  // One reveal wins: it is marked shown in one conditional statement. The sealed copy itself is kept until the key has
  // also been emailed (so support can resend a failed email), then deleted by whichever of the two lands second.
  const won = await db
    .update(O)
    .set({ metadata: sql`coalesce(${O.metadata}, '{}'::jsonb) || ${JSON.stringify({ licenseRevealedAt: new Date().toISOString() })}::jsonb` })
    .where(and(eq(O.id, order.id), sql`${O.metadata}->>'licenseRevealedAt' is null`))
    .returning({ id: O.id });
  if (!won.length) return Response.json({ shown: true, ...done });
  await dropSealedWhenDelivered(order.id);
  const key = openKey(meta.licenseSealed);
  if (!key || key.slice(-4) !== lic.keyLast4) return Response.json({ shown: true, ...done });
  return Response.json({ key, ...done }, { headers: { "cache-control": "no-store" } });
}
