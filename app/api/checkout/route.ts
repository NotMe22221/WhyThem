import { NextRequest } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, has, isProd } from "@/lib/env";
import { getReport, kickoff, tokenOk, track } from "@/lib/reports";
import { PRESETS, TIERS } from "@/lib/pipeline/presets";
import { createCheckout, describeStripeError, lineItem, stripe } from "@/lib/stripe";
import { normalizeDomain } from "@/lib/domains";
import { slugKey } from "@/lib/analysis/matcher";
import { fulfillAgency } from "@/lib/fulfill";
import { liveSlots } from "@/lib/slots";
import { REF_COOKIE, REF_RE, recordReferral } from "@/lib/referrals";
import { upgradableSnapshot, upgradeCreditCents } from "@/lib/upgrade";
import { GUARANTEE } from "@/lib/guarantee";

/** Shared Checkout settings: 2h expiry + Stripe's recovery link (emailed only to people who opted in), guarantee on the pay page. */
const sessionExtras = (terms: string = GUARANTEE.long) => ({
  expires_at: Math.floor(Date.now() / 1000) + 2 * 3600,
  after_expiration: { recovery: { enabled: true, allow_promotion_codes: true } },
  custom_text: { submit: { message: `${terms} One-time payment, no subscription.` } },
});

const ReportBody = z.object({
  tier: z.enum(["snapshot", "pro"]),
  reportId: z.string(),
  token: z.string(),
  email: z.string().email(),
  consent: z.boolean().optional(),
  /** Done-for-you (Pro only): fixed $490 total, Pro Report included. */
  dfy: z.boolean().optional(),
  rerun: z.boolean().optional(),
  upgradeFrom: z.string().optional(),
  upgradeToken: z.string().optional(),
  prompts: z.array(z.object({ text: z.string().min(5).max(300), intent: z.string() })).min(3).max(60),
  competitors: z.array(z.object({ name: z.string().min(1).max(80), domain: z.string().max(200) })).min(1).max(15),
});
const AgencyBody = z.object({
  tier: z.enum(["agency3", "agency10", "agency25"]),
  email: z.string().email(),
  agencyDomain: z.string().min(3).max(200),
  consent: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const json = await req.json().catch(() => null);
  const refRaw = req.cookies.get(REF_COOKIE)?.value?.toLowerCase();
  const ref = refRaw && REF_RE.test(refRaw) ? refRaw : undefined;
  const db = await getDb();

  /* ---------- Agency packs ---------- */
  if (json?.tier === "agency3" || json?.tier === "agency10" || json?.tier === "agency25") {
    const p = AgencyBody.safeParse(json);
    if (!p.success) return Response.json({ error: "Enter your email and agency website." }, { status: 400 });
    const domain = normalizeDomain(p.data.agencyDomain);
    if (!domain) return Response.json({ error: "Invalid agency website." }, { status: 400 });
    const tier = TIERS[p.data.tier];
    const [order] = await db
      .insert(schema.orders)
      .values({ tier: p.data.tier, amountCents: tier.priceCents, metadata: { email: p.data.email, agencyDomain: domain, consent: !!p.data.consent, ...(ref ? { ref } : {}) } })
      .returning();
    const s = stripe();
    if (!s) {
      if (isProd) return Response.json({ error: "Payments are not configured." }, { status: 503 });
      const url = await fulfillAgency(order.id, { email: p.data.email, agencyDomain: domain, devMode: true });
      return Response.json({ url });
    }
    let session;
    try {
      session = await createCheckout(s, {
      mode: "payment",
      line_items: [lineItem(`WhyThem ${tier.name}`, tier.priceCents, `${tier.credits} white-label AI visibility reports. No subscription.`)],
      customer_email: p.data.email,
      customer_creation: "always",
      allow_promotion_codes: true,
      metadata: { orderId: order.id, tier: p.data.tier },
      ...sessionExtras(GUARANTEE.agency),
      success_url: `${appUrl}/agency/welcome?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/agencies`,
      });
    } catch (err) {
      const e = describeStripeError(err);
      // The order stays "pending" (never paid, never counted).
      return Response.json({ error: e.message, code: e.type, detail: e.detail }, { status: 502 });
    }
    await db.update(schema.orders).set({ stripeCheckoutSessionId: session.id }).where(eq(schema.orders.id, order.id));
    await track("checkout_started", { tier: p.data.tier });
    return Response.json({ url: session.url });
  }

  /* ---------- Snapshot / Pro ---------- */
  const p = ReportBody.safeParse(json);
  if (!p.success) return Response.json({ error: "Please check your email, questions and competitors." }, { status: 400 });
  const r = await getReport(p.data.reportId);
  if (!r || !tokenOk(r.accessToken, p.data.token) || !["draft", "awaiting_payment"].includes(r.status)) {
    return Response.json({ error: "This checkout has expired. Please start again." }, { status: 400 });
  }
  const tier = TIERS[p.data.tier];
  const max = PRESETS[p.data.tier].promptCount;
  const prompts = p.data.prompts.slice(0, max);
  const competitors = p.data.competitors
    .map((c) => ({ key: slugKey(c.name), name: c.name.trim(), domain: normalizeDomain(c.domain) ?? `${slugKey(c.name)}.com` }))
    .filter((c, i, arr) => arr.findIndex((x) => x.key === c.key) === i);

  await db.delete(schema.prompts).where(eq(schema.prompts.reportId, r.id));
  await db.insert(schema.prompts).values(prompts.map((x, i) => ({ reportId: r.id, text: x.text.trim(), intent: x.intent, position: i, userEdited: true })));
  await db.update(schema.reports).set({ kind: p.data.tier, email: p.data.email, competitors, status: "awaiting_payment" }).where(eq(schema.reports.id, r.id));

  // Pro already includes a re-run: never charge for the add-on there.
  const withRerun = !!p.data.rerun && p.data.tier === "snapshot";
  const addons = withRerun ? ["rerun"] : [];
  // Snapshot -> Pro upgrade: credit what they paid, once, for the same report chain.
  const up =
    p.data.tier === "pro" && p.data.upgradeFrom && r.source === "upgrade" && r.parentReportId === p.data.upgradeFrom
      ? await upgradableSnapshot(p.data.upgradeFrom, p.data.upgradeToken)
      : null;
  // Slot pricing: the server reads the live price from real sales at this moment (never the browser's number).
  const slots = await liveSlots();
  const credit = up ? await upgradeCreditCents(up, slots.pro.priceCents) : 0;
  const dfy = !!p.data.dfy && p.data.tier === "pro" && !up;
  const baseCents = dfy ? slots.dfy.priceCents : p.data.tier === "pro" ? slots.pro.priceCents : slots.snapshot.priceCents;
  const amount = baseCents + (withRerun ? TIERS.rerun.priceCents : 0) - credit;
  const [order] = await db
    .insert(schema.orders)
    .values({ tier: up ? "upgrade" : dfy ? "dfy" : p.data.tier, reportId: r.id, amountCents: amount, addons, metadata: { email: p.data.email, domain: r.domain, consent: !!p.data.consent, ...(up ? { upgradeFrom: up.id } : {}), ...(ref ? { ref } : {}) } })
    .returning();

  const s = stripe();
  if (!s) {
    if (isProd || has.stripe) return Response.json({ error: "Payments are not configured." }, { status: 503 });
    // Local development without Stripe: run immediately (order stays unpaid/test — never counted).
    await db.update(schema.orders).set({ status: "dev_unpaid" }).where(eq(schema.orders.id, order.id));
    await recordReferral({ ...order, status: "dev_unpaid" }, p.data.email); // local testing only (this path never runs in production)
    await db.update(schema.reports).set({ status: "queued", orderId: order.id }).where(eq(schema.reports.id, r.id));
    await kickoff(r.id);
    return Response.json({ url: `${appUrl}/r/${r.id}?t=${r.accessToken}` });
  }
  const items = up
    ? [lineItem(`WhyThem Pro Report upgrade — ${r.domain}`, baseCents - credit, `Pro Report with your $${credit / 100} Snapshot payment credited. One-time, no subscription.`)]
    : dfy
      ? [lineItem(`WhyThem Done-for-you — ${r.domain}`, baseCents, "Pro Report plus implementation: comparison and FAQ pages written, pitches to the top 5 pages AI cites, walkthrough video. Delivered within 7 days.")]
      : [lineItem(`WhyThem ${tier.name} — ${r.domain}`, baseCents, "One-time AI search visibility report. No subscription.")];
  if (withRerun) items.push(lineItem("Re-run with before/after comparison (day 7–60)", TIERS.rerun.priceCents));
  let session;
  try {
    session = await createCheckout(s, {
    mode: "payment",
    line_items: items,
    customer_email: p.data.email,
    customer_creation: "always",
    allow_promotion_codes: true,
    metadata: { orderId: order.id, reportId: r.id, tier: dfy ? "dfy" : p.data.tier },
    payment_intent_data: { metadata: { orderId: order.id, reportId: r.id } },
    ...sessionExtras(dfy ? GUARANTEE.dfy : GUARANTEE.long),
    success_url: `${appUrl}/r/${r.id}?t=${r.accessToken}&paid=1`,
    // Backing out of Stripe reopens the same draft (questions, competitors, email) on the pay step.
    cancel_url: `${appUrl}/checkout?tier=${p.data.tier}&domain=${encodeURIComponent(r.domain)}&draft=${r.id}&dt=${encodeURIComponent(r.accessToken)}${dfy ? "&dfy=1" : ""}`,
    });
  } catch (err) {
    const e = describeStripeError(err);
    // The order stays "pending" (never counted) and the draft stays payable, so Pay can simply be pressed again.
    return Response.json({ error: e.message, code: e.type, detail: e.detail }, { status: 502 });
  }
  await db.update(schema.orders).set({ stripeCheckoutSessionId: session.id }).where(eq(schema.orders.id, order.id));
  await track("checkout_started", { tier: p.data.tier, domain: r.domain }, r.id);
  return Response.json({ url: session.url });
}
