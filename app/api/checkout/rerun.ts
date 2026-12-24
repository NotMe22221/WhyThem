import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, has, isProd } from "@/lib/env";
import { createReport, getReport, tokenOk, track } from "@/lib/reports";
import { checkExtraRerun, extraRerunMessage } from "@/lib/rerun";
import { carriedPlanState } from "@/lib/plan";
import { isUniqueViolation } from "@/lib/db-errors";
import { TIERS } from "@/lib/pipeline/presets";
import { createCheckout, describeStripeError, lineItem, sessionExtras, stripe } from "@/lib/stripe";
import { GUARANTEE } from "@/lib/guarantee";
import { fulfilWithoutStripe } from "@/lib/fulfill";
import { claimReward, customerFor, readyRewards, rewardFor } from "@/lib/friend-referral";

type Report = NonNullable<Awaited<ReturnType<typeof getReport>>>;
const childUrl = (c: { id: string; accessToken: string }, paid = true) => `${appUrl}/r/${c.id}?t=${encodeURIComponent(c.accessToken)}${paid ? "&paid=1" : ""}`;

/**
 * The child report a $39 re-run will fill: chained to the report being re-run (always the newest complete run, so the
 * reports_one_rerun index holds), status awaiting_payment, with the parent's questions and competitors, and the plan's
 * finished fixes carried over. An unpaid child from an earlier, abandoned checkout is reused.
 */
async function rerunChild(parent: Report): Promise<Report | { blocked: string }> {
  const db = await getDb();
  const R = schema.reports;
  const find = async () => (await db.select().from(R).where(and(eq(R.parentReportId, parent.id), eq(R.source, "rerun"))).limit(1))[0];
  let child = await find();
  if (!child) {
    try {
      child = await createReport({
        kind: parent.kind as "snapshot" | "pro",
        domain: parent.domain,
        email: parent.email,
        source: "rerun",
        status: "draft",
        competitors: parent.competitors,
        whiteLabel: parent.whiteLabel,
        parentReportId: parent.id,
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      child = await find(); // a parallel request created it
    }
  }
  if (!child || !["draft", "awaiting_payment"].includes(child.status)) return { blocked: "A re-run of this report has already started. Check your email for the link." };
  const [hasPrompt] = await db.select({ id: schema.prompts.id }).from(schema.prompts).where(eq(schema.prompts.reportId, child.id)).limit(1);
  if (!hasPrompt) {
    const prompts = await db.select().from(schema.prompts).where(eq(schema.prompts.reportId, parent.id)).orderBy(schema.prompts.position);
    if (prompts.length) {
      await db
        .insert(schema.prompts)
        .values(prompts.map((x) => ({ reportId: child!.id, text: x.text, intent: x.intent, position: x.position, userEdited: x.userEdited })));
    }
  }
  const [ready] = await db
    .update(R)
    .set({ status: "awaiting_payment", competitors: parent.competitors, planState: { ...carriedPlanState(parent.planState), ...(child.planState ?? {}) } })
    .where(and(eq(R.id, child.id), inArray(R.status, ["draft", "awaiting_payment"])))
    .returning();
  return ready ?? { blocked: "A re-run of this report has already started. Check your email for the link." };
}

/** Expire earlier unpaid sessions for this child, so only one can be paid (as the other checkouts do). */
async function supersedeOlder(childId: string) {
  const db = await getDb();
  const s0 = stripe();
  const older = await db
    .select({ id: schema.orders.id, session: schema.orders.stripeCheckoutSessionId })
    .from(schema.orders)
    .where(and(eq(schema.orders.reportId, childId), eq(schema.orders.status, "pending"), isNotNull(schema.orders.stripeCheckoutSessionId)));
  for (const o of older) {
    if (s0 && o.session) await s0.checkout.sessions.expire(o.session).catch(() => {});
    await db.update(schema.orders).set({ status: "superseded" }).where(and(eq(schema.orders.id, o.id), eq(schema.orders.status, "pending")));
  }
}

/**
 * A free re-run with a friend-referral reward: one $0 order, the reward marked redeemed in one conditional UPDATE
 * (parallel clicks redeem it once), then the child is queued without Stripe. Returns null when no reward could be
 * used, so the caller falls back to the paid flow.
 */
async function redeemReward(parent: Report, child: Report): Promise<Response | null> {
  if (!parent.email) return null;
  const db = await getDb();
  // A parallel click already used a reward for this very re-run: that one is starting it. Never spend a second.
  if (await rewardFor(child.id)) return Response.json({ url: childUrl(child, false) });
  const customer = await customerFor(parent.email);
  for (const w of (await readyRewards(customer.id)).slice(0, 3)) {
    // false: this reward was used meanwhile, or another reward just won this re-run (checked below).
    if (!(await claimReward(w.id, child.id))) {
      if (await rewardFor(child.id)) return Response.json({ url: childUrl(child, false) });
      continue;
    }
    const [order] = await db
      .insert(schema.orders)
      .values({
        tier: "rerun",
        reportId: child.id,
        customerId: customer.id,
        amountCents: 0,
        status: "paid",
        paidAt: new Date(),
        addons: [],
        metadata: { kind: parent.kind, rerunOf: parent.id, email: parent.email, domain: parent.domain, rewardId: w.id, listCents: 0 },
      })
      .returning();
    await fulfilWithoutStripe(order.id, parent.email);
    await track("rerun_reward_used", { kind: parent.kind }, child.id);
    return Response.json({ url: childUrl(child, false) });
  }
  // Lost a race to a parallel click that used a reward for this very re-run: that one is starting it.
  if (await rewardFor(child.id)) return Response.json({ url: childUrl(child, false) });
  return null;
}

/** POST /api/checkout { rerunOf, token, priceToken?, credit? }: a $39 re-run of the newest run, compared with it. */
export async function rerunCheckout(body: { rerunOf: string; token: string; credit?: boolean }) {
  const db = await getDb();
  const parent = await getReport(body.rerunOf);
  if (!parent || !tokenOk(parent.accessToken, body.token)) return Response.json({ error: "This re-run link isn't valid. Open it again from your report." }, { status: 404 });
  const { eligibility } = await checkExtraRerun(parent);
  if (!eligibility.ok) return Response.json({ error: extraRerunMessage(eligibility), code: eligibility.reason }, { status: 409 });

  const child = await rerunChild(parent);
  if ("blocked" in child) return Response.json({ error: child.blocked }, { status: 409 });

  // Pressing Pay again (or using a reward after an abandoned payment) replaces the earlier session for this re-run.
  await supersedeOlder(child.id);
  if (body.credit) {
    const free = await redeemReward(parent, child);
    if (free) return free;
  }

  const amount = TIERS.rerun.priceCents;
  const email = parent.email ?? "";
  const [order] = await db
    .insert(schema.orders)
    .values({
      tier: "rerun",
      reportId: child.id,
      amountCents: amount,
      addons: [],
      // kind = the parent's kind: fulfilment queues the child as that kind (lib/fulfill queuePaidReport).
      metadata: { kind: parent.kind, rerunOf: parent.id, email, domain: parent.domain, listCents: amount },
    })
    .returning();

  const s = stripe();
  if (!s) {
    if (isProd || has.stripe) return Response.json({ error: "Payments are not configured." }, { status: 503 });
    // Local development without Stripe: run immediately (order stays unpaid/test, never counted).
    await db.update(schema.orders).set({ status: "dev_unpaid" }).where(eq(schema.orders.id, order.id));
    await fulfilWithoutStripe(order.id, email);
    return Response.json({ url: childUrl(child, false) });
  }
  let session;
  try {
    session = await createCheckout(s, {
      mode: "payment",
      line_items: [
        lineItem(
          `WhyThem re-run: ${parent.domain}`,
          amount,
          "The same questions and competitors, asked again on every engine, then compared with your latest report. One-time, no subscription.",
        ),
      ],
      ...(email ? { customer_email: email } : {}),
      customer_creation: "always",
      allow_promotion_codes: true,
      metadata: { orderId: order.id, reportId: child.id, tier: "rerun" },
      payment_intent_data: { metadata: { orderId: order.id, reportId: child.id } },
      ...sessionExtras(GUARANTEE.long),
      success_url: childUrl(child),
      cancel_url: `${appUrl}/checkout?tier=rerun&rerunOf=${parent.id}&rt=${encodeURIComponent(parent.accessToken)}`,
    });
  } catch (err) {
    const e = describeStripeError(err);
    return Response.json({ error: e.message, code: e.type, detail: e.detail }, { status: 502 });
  }
  await db.update(schema.orders).set({ stripeCheckoutSessionId: session.id }).where(eq(schema.orders.id, order.id));
  await track("checkout_started", { tier: "rerun", kind: parent.kind, domain: parent.domain }, child.id);
  return Response.json({ url: session.url });
}
