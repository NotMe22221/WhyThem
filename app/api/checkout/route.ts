import { NextRequest } from "next/server";
import { z } from "zod";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, has, isProd } from "@/lib/env";
import { getReport, tokenOk, track } from "@/lib/reports";
import { PRESETS, TIERS } from "@/lib/pipeline/presets";
import { createCheckout, describeStripeError, lineItem, sessionExtras, stripe } from "@/lib/stripe";
import { normalizeDomain } from "@/lib/domains";
import { slugKey } from "@/lib/analysis/matcher";
import { liveSlots, recentSlots } from "@/lib/slots";
import { honouredPriceCents } from "@/lib/money";
import { shownPriceCents } from "@/lib/price-token";
import { dollars } from "@/lib/ladder";
import { startAgencyCheckout } from "@/lib/agency-checkout";
import { REF_COOKIE, REF_RE, recordReferral } from "@/lib/referrals";
import { upgradableSnapshot, upgradeCreditCents } from "@/lib/upgrade";
import { GUARANTEE } from "@/lib/guarantee";
import { dfyBlockMessage, dfyUpgradeFor, dfyUpgradePriceCents, isDfyUpgrade } from "@/lib/dfy-upgrade";
import { fulfilWithoutStripe, startDevDfyUpgrade } from "@/lib/fulfill";
import { FRIEND_COOKIE, friendQuote } from "@/lib/friend-referral";
import { heldPriceFor, verifiedHold } from "@/lib/price-hold";
import { rerunCheckout } from "./rerun";
import { licenseCheckout, runWithLicense } from "./license";
import { LICENSE_IDS } from "@/lib/pipeline/presets";
import { clientKey } from "@/lib/guards";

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
  /** Server-signed proof of the price the checkout page showed (honoured for a short while if the slot price moved up). */
  priceToken: z.string().max(300).optional(),
  /** The friend discount the page showed (0 for none). Must equal the server's, or the buyer is asked to review the total. */
  friendCents: z.number().int().min(0).max(1_000_000).optional(),
  /** The free check this checkout started from: its 48-hour price hold applies (checked here, never trusted). */
  teaserId: z.string().max(64).optional(),
  teaserToken: z.string().max(200).optional(),
  /** Run this report with a license credit instead of paying (lib/licenses). Never in a URL: posted from the page. */
  licenseKey: z.string().max(80).optional(),
  prompts: z.array(z.object({ text: z.string().min(5).max(300), intent: z.string() })).min(3).max(60),
  competitors: z.array(z.object({ name: z.string().min(1).max(80), domain: z.string().max(200) })).min(1).max(15),
});
/** Pro Report -> Done-for-you for an existing, paid Pro report (owner token). No new run. */
const DfyUpgradeBody = z.object({
  dfyFor: z.string().min(10).max(64),
  token: z.string().min(10).max(200),
  priceToken: z.string().max(300).optional(),
});
/** A $39 re-run of the newest run in a report's chain (owner token); `credit` uses a friend-referral reward instead. */
const RerunBody = z.object({
  rerunOf: z.string().min(10).max(64),
  token: z.string().min(10).max(200),
  priceToken: z.string().max(300).optional(),
  credit: z.boolean().optional(),
});
/** A report-credit license (lib/licenses): one payment for N reports, never discounted. */
const LicenseBody = z.object({
  tier: z.enum(LICENSE_IDS as [string, ...string[]]),
  email: z.string().email(),
  priceToken: z.string().max(300).optional(),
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
    // (Top-ups for a signed-in agency go through the dashboard's server action, with the agency from the session.)
    const res = await startAgencyCheckout({ tier: p.data.tier, email: p.data.email, agencyDomain: domain, consent: !!p.data.consent, ref });
    return "url" in res ? Response.json({ url: res.url }) : Response.json({ error: res.error, code: res.code, detail: res.detail }, { status: res.status });
  }

  /* ---------- Report-credit licenses ---------- */
  if (typeof json?.tier === "string" && json.tier.startsWith("lic_")) {
    const p = LicenseBody.safeParse(json);
    if (!p.success) return Response.json({ error: "Enter the email the license key should go to." }, { status: 400 });
    // No referral `ref`: licenses earn no agency commission.
    return licenseCheckout({ tier: p.data.tier as (typeof LICENSE_IDS)[number], email: p.data.email, priceToken: p.data.priceToken });
  }

  /* ---------- Pro -> Done-for-you upgrade ---------- */
  if (json && typeof json === "object" && "dfyFor" in json) {
    const p = DfyUpgradeBody.safeParse(json);
    if (!p.success) return Response.json({ error: "This upgrade link isn't valid. Open it again from your report." }, { status: 400 });
    return dfyUpgradeCheckout(p.data, ref);
  }

  /* ---------- Paid re-run ($39) or a free one with a friend reward ---------- */
  if (json && typeof json === "object" && "rerunOf" in json) {
    const p = RerunBody.safeParse(json);
    if (!p.success) return Response.json({ error: "This re-run link isn't valid. Open it again from your report." }, { status: 400 });
    return rerunCheckout(p.data);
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

  // Run it with a license credit: no payment, no add-ons, no discounts (the license decides Snapshot or Pro).
  if (p.data.licenseKey) {
    return runWithLicense(r, { key: p.data.licenseKey, email: p.data.email, consent: p.data.consent, prompts: p.data.prompts, competitors }, clientKey(req));
  }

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
  // Slot pricing: the server reads the live price from real sales at this moment (never the browser's number). The
  // price is then fixed in the Stripe session, so nobody pays more than Stripe shows them. If the price moved up while
  // the buyer had our checkout page open, the price that page showed is honoured, but only as vouched for by the
  // page's signed price token (lib/price-token), never as a number the request sends.
  const [slots, recent] = await Promise.all([liveSlots(), recentSlots()]);
  const dfy = !!p.data.dfy && p.data.tier === "pro" && !up;
  const product = dfy ? "dfy" : p.data.tier;
  const honoured = honouredPriceCents(shownPriceCents(p.data.priceToken, product), recent[product].priceCents, slots[product].priceCents);
  // A personal 48-hour price hold from the buyer's free check (lib/price-hold): charged only when it's lower, unexpired,
  // and the teaser's owner token and website match. Never for done-for-you or upgrades.
  const hold = up || dfy ? null : await verifiedHold({ teaserId: p.data.teaserId, teaserToken: p.data.teaserToken, domain: r.domain });
  const heldCents = heldPriceFor(hold, product, honoured);
  const baseCents = heldCents ?? honoured;
  const credit = up ? await upgradeCreditCents(up, baseCents) : 0;
  // Friend referral (wt_friend): 20% off the base price of a first Snapshot or Pro Report, never on Done-for-you,
  // upgrades or the re-run add-on. The same function priced the quote the page showed, so the totals match.
  const friend = await friendQuote({ code: req.cookies.get(FRIEND_COOKIE)?.value, email: p.data.email, domain: r.domain, tier: p.data.tier, dfy, upgrade: !!up, baseCents });
  const friendCents = friend.discountCents ?? 0;
  // The page must have shown this exact discount, so the total on the page is the total Stripe charges. It differs when
  // the quote call failed (network, rate limit) or the invite cookie changed meanwhile: show the right total first.
  if (p.data.friendCents !== undefined && p.data.friendCents !== friendCents) {
    return Response.json(
      { error: "Your price changed. Please check the total and press Pay again.", code: "price_changed", friend: { discountCents: friend.discountCents, reason: friend.publicReason, note: friend.note } },
      { status: 409 },
    );
  }
  const amount = baseCents - friendCents + (withRerun ? TIERS.rerun.priceCents : 0) - credit;
  // An agency's commission (wt_ref) isn't paid on top of a friend discount.
  const agencyRef = friendCents ? undefined : ref;

  // Pressing Pay again (e.g. after Stripe's back link) replaces the earlier session: expire it so only one can be paid.
  // A copy of an expired session can still be paid via Stripe's recovery link; the webhook then delivers what THAT
  // order paid for, or flags a second payment for a refund.
  const s0 = stripe();
  const older = await db
    .select({ id: schema.orders.id, session: schema.orders.stripeCheckoutSessionId })
    .from(schema.orders)
    .where(and(eq(schema.orders.reportId, r.id), eq(schema.orders.status, "pending"), isNotNull(schema.orders.stripeCheckoutSessionId)));
  for (const o of older) {
    if (s0 && o.session) await s0.checkout.sessions.expire(o.session).catch(() => {});
    await db.update(schema.orders).set({ status: "superseded" }).where(and(eq(schema.orders.id, o.id), inArray(schema.orders.status, ["pending"])));
  }

  const [order] = await db
    .insert(schema.orders)
    .values({
      tier: up ? "upgrade" : dfy ? "dfy" : p.data.tier,
      reportId: r.id,
      amountCents: amount,
      addons,
      metadata: {
        email: p.data.email,
        domain: r.domain,
        consent: !!p.data.consent,
        // Before the friend discount (kept apart in friendDiscountCents), so reports and recovery emails never mistake
        // the discounted total for a list price. Upgrades: after the Snapshot credit (creditCents), as before.
        listCents: amount + friendCents,
        // What this order pays for (CODE-2): the webhook restores it onto the report if this is the order that's paid.
        kind: p.data.tier,
        prompts: prompts.map((x) => ({ text: x.text.trim(), intent: x.intent })),
        competitors,
        ...(up ? { upgradeFrom: up.id, creditCents: credit } : {}),
        // Charged a held price: what new orders cost at that moment is kept for the record (revenue is amountCents as always).
        ...(heldCents != null ? { heldPrice: true, heldFrom: p.data.teaserId, liveCents: slots[product].priceCents } : {}),
        ...(friendCents ? { friendRef: friend.code, friendDiscountCents: friendCents } : {}),
        ...(agencyRef ? { ref: agencyRef } : {}),
      },
    })
    .returning();

  const s = stripe();
  if (!s) {
    if (isProd || has.stripe) return Response.json({ error: "Payments are not configured." }, { status: 503 });
    // Local development without Stripe: run immediately (order stays unpaid/test — never counted).
    await db.update(schema.orders).set({ status: "dev_unpaid" }).where(eq(schema.orders.id, order.id));
    await recordReferral({ ...order, status: "dev_unpaid" }, p.data.email); // local testing only (this path never runs in production)
    await fulfilWithoutStripe(order.id, p.data.email);
    return Response.json({ url: `${appUrl}/r/${r.id}?t=${r.accessToken}` });
  }
  const items = up
    ? [lineItem(`WhyThem Pro Report upgrade — ${r.domain}`, baseCents - credit, `Pro Report with your ${dollars(credit)} Snapshot payment credited. One-time, no subscription.`)]
    : dfy
      ? [lineItem(`WhyThem Done-for-you — ${r.domain}`, baseCents, "Pro Report plus implementation: comparison and FAQ pages written, pitches to the top 5 pages AI cites, walkthrough video. Delivered within 7 days.")]
      : [
          lineItem(
            `WhyThem ${tier.name} — ${r.domain}`,
            baseCents - friendCents,
            `One-time AI search visibility report${heldCents != null ? `, at the ${dollars(heldCents)} price held from your free check` : ""}${friendCents ? `, with your friend's 20% discount (−${dollars(friendCents)})` : ""}. No subscription.`,
          ),
        ];
  if (withRerun) items.push(lineItem("Re-run with before/after comparison (day 7–60)", TIERS.rerun.priceCents));
  let session;
  try {
    session = await createCheckout(s, {
    mode: "payment",
    line_items: items,
    customer_email: p.data.email,
    customer_creation: "always",
    // Promotion codes can't be combined with the friend discount.
    allow_promotion_codes: !friendCents,
    metadata: { orderId: order.id, reportId: r.id, tier: dfy ? "dfy" : p.data.tier, ...(friendCents ? { friendRef: friend.code ?? "" } : {}) },
    payment_intent_data: { metadata: { orderId: order.id, reportId: r.id } },
    ...sessionExtras(dfy ? GUARANTEE.dfy : GUARANTEE.long),
    ...(friendCents ? { after_expiration: { recovery: { enabled: true, allow_promotion_codes: false } } } : {}),
    success_url: `${appUrl}/r/${r.id}?t=${r.accessToken}&paid=1`,
    // Backing out of Stripe reopens the same draft (questions, competitors, email) on the pay step.
    cancel_url: `${appUrl}/checkout?tier=${p.data.tier}&domain=${encodeURIComponent(r.domain)}&draft=${r.id}&dt=${encodeURIComponent(r.accessToken)}${dfy ? "&dfy=1" : ""}${p.data.teaserId && p.data.teaserToken ? `&teaser=${encodeURIComponent(p.data.teaserId)}&tt=${encodeURIComponent(p.data.teaserToken)}` : ""}`,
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

/**
 * Done-for-you for a Pro report that's already paid and built: charge the live Done-for-you price minus the Pro
 * payment, and (once paid) start the done-for-you work from that report. Nothing is re-run.
 */
async function dfyUpgradeCheckout(body: z.infer<typeof DfyUpgradeBody>, ref: string | undefined) {
  const db = await getDb();
  const up = await dfyUpgradeFor(body.dfyFor, body.token);
  if (!isDfyUpgrade(up)) {
    const msg = dfyBlockMessage(up.blocked) ?? "This report can't be upgraded to Done-for-you. Reply to your order email and we'll sort it out.";
    return Response.json({ error: msg, code: up.blocked }, { status: up.blocked === "not_found" ? 404 : 409 });
  }
  const r = up.report;
  const [slots, recent] = await Promise.all([liveSlots(), recentSlots()]);
  const dfyCents = honouredPriceCents(shownPriceCents(body.priceToken, "dfy"), recent.dfy.priceCents, slots.dfy.priceCents);
  const amount = dfyUpgradePriceCents(dfyCents, up.paidCents);
  const credit = dfyCents - amount;
  const email = r.email ?? "";

  // Pressing Pay again replaces the earlier upgrade session for this report.
  const s0 = stripe();
  const older = await db
    .select({ id: schema.orders.id, session: schema.orders.stripeCheckoutSessionId })
    .from(schema.orders)
    .where(and(eq(schema.orders.reportId, r.id), eq(schema.orders.tier, "dfy"), eq(schema.orders.status, "pending"), isNotNull(schema.orders.stripeCheckoutSessionId)));
  for (const o of older) {
    if (s0 && o.session) await s0.checkout.sessions.expire(o.session).catch(() => {});
    await db.update(schema.orders).set({ status: "superseded" }).where(and(eq(schema.orders.id, o.id), inArray(schema.orders.status, ["pending"])));
  }

  const [order] = await db
    .insert(schema.orders)
    .values({
      tier: "dfy",
      reportId: r.id,
      amountCents: amount,
      addons: [],
      metadata: {
        email,
        domain: r.domain,
        consent: false,
        listCents: amount,
        // Done-for-you for this existing report: fulfilment starts the work and never queues a new run.
        dfyFor: r.id,
        proOrderId: up.proOrderId,
        creditCents: credit,
        dfyCents,
        ...(ref ? { ref } : {}),
      },
    })
    .returning();

  const done = `${appUrl}/checkout/done?r=${r.id}&t=${encodeURIComponent(r.accessToken)}`;
  const s = stripe();
  if (!s) {
    if (isProd || has.stripe) return Response.json({ error: "Payments are not configured." }, { status: 503 });
    // Local development without Stripe: the order stays unpaid (never counted); the work is flagged as if paid.
    await db.update(schema.orders).set({ status: "dev_unpaid" }).where(eq(schema.orders.id, order.id));
    await startDevDfyUpgrade(order.id, email);
    return Response.json({ url: done });
  }
  let session;
  try {
    session = await createCheckout(s, {
      mode: "payment",
      line_items: [
        lineItem(
          `WhyThem Done-for-you — ${r.domain}`,
          amount,
          `Done-for-you for your Pro Report, with your ${dollars(credit)} Pro payment counted: comparison and FAQ pages written, pitches to the top 5 pages AI cites, walkthrough video. Delivered within 7 days.`,
        ),
      ],
      ...(email ? { customer_email: email } : {}),
      customer_creation: "always",
      allow_promotion_codes: true,
      metadata: { orderId: order.id, reportId: r.id, tier: "dfy" },
      payment_intent_data: { metadata: { orderId: order.id, reportId: r.id } },
      ...sessionExtras(GUARANTEE.dfy),
      success_url: `${done}&paid=1`,
      cancel_url: `${appUrl}/checkout?tier=dfy&dfyFor=${r.id}&dt=${encodeURIComponent(r.accessToken)}`,
    });
  } catch (err) {
    const e = describeStripeError(err);
    return Response.json({ error: e.message, code: e.type, detail: e.detail }, { status: 502 });
  }
  await db.update(schema.orders).set({ stripeCheckoutSessionId: session.id }).where(eq(schema.orders.id, order.id));
  await track("checkout_started", { tier: "dfy", upgrade: "pro", domain: r.domain }, r.id);
  return Response.json({ url: session.url });
}
