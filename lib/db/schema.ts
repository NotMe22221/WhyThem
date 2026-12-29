import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  numeric,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const customers = pgTable("customers", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name"),
  stripeCustomerId: text("stripe_customer_id"),
  source: text("source"),
  utm: jsonb("utm"),
  /** Friend referral code: whythem.dev/invite/<code> (lib/friend-referral). Created on first use. */
  refCode: text("ref_code").unique(),
  createdAt: createdAt(),
});

export const agencies = pgTable("agencies", {
  id: id(),
  customerId: uuid("customer_id").references(() => customers.id),
  agencyName: text("agency_name"),
  domain: text("domain"),
  logoUrl: text("logo_url"),
  primaryColor: text("primary_color"),
  contactEmail: text("contact_email"),
  bookingUrl: text("booking_url"),
  showPoweredBy: boolean("show_powered_by").notNull().default(false),
  refCode: text("ref_code").unique(), // referral link code: whythem.dev/?ref=<code>
  creditsSnapshot: integer("credits_snapshot").notNull().default(0),
  creditsPro: integer("credits_pro").notNull().default(0),
  creditsTeaser: integer("credits_teaser").notNull().default(0),
  createdAt: createdAt(),
});

export const orders = pgTable(
  "orders",
  {
    id: id(),
    customerId: uuid("customer_id").references(() => customers.id),
    agencyId: uuid("agency_id"),
    reportId: uuid("report_id"),
    tier: text("tier").notNull(), // snapshot | pro | agency10 | agency25 | upgrade
    addons: jsonb("addons").$type<string[]>().default([]),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("usd"),
    stripeCheckoutSessionId: text("stripe_checkout_session_id"),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    stripeChargeId: text("stripe_charge_id"),
    stripeFeeCents: integer("stripe_fee_cents"),
    netCents: integer("net_cents"),
    status: text("status").notNull().default("pending"), // pending | paid | refunded | partially_refunded | disputed
    refundedCents: integer("refunded_cents").notNull().default(0),
    livemode: boolean("livemode").notNull().default(false),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    metadata: jsonb("metadata"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("orders_session_idx").on(t.stripeCheckoutSessionId)],
);

export const brands = pgTable("brands", {
  id: id(),
  domain: text("domain").notNull().unique(),
  name: text("name"),
  profile: jsonb("profile"), // BrandProfile (LLM P1 output)
  contextBrand: jsonb("context_brand"), // raw-ish Context.dev brand payload (trimmed)
  siteAnalysis: jsonb("site_analysis"), // pages, tech audit inputs
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reports = pgTable(
  "reports",
  {
    id: id(),
    accessToken: text("access_token").notNull(), // owner token: email capture, checkout prefill, plan edits, re-run
    /** Read-only token for links the owner shares (results only). Created on first use. */
    shareToken: text("share_token"),
    kind: text("kind").notNull(), // teaser | snapshot | pro | leaderboard
    status: text("status").notNull().default("draft"),
    progress: jsonb("progress").$type<ReportProgress>(),
    domain: text("domain").notNull(),
    brandId: uuid("brand_id").references(() => brands.id),
    email: text("email"),
    source: text("source"),
    orderId: uuid("order_id"),
    agencyId: uuid("agency_id"),
    parentReportId: uuid("parent_report_id"),
    whiteLabel: jsonb("white_label"),
    config: jsonb("config"),
    competitors: jsonb("competitors"),
    demo: boolean("demo").notNull().default(false),
    score: integer("score"),
    metrics: jsonb("metrics"),
    recommendations: jsonb("recommendations"),
    fixkit: jsonb("fixkit"),
    planState: jsonb("plan_state").$type<Record<string, boolean>>(), // action-plan checklist: taskId -> done
    /** Opted in to follow-up emails (tips, checkout reminder, launch-price reminder). Unticked by default. */
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    techAudit: jsonb("tech_audit"),
    summary: jsonb("summary"),
    error: text("error"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("reports_domain_idx").on(t.domain),
    index("reports_status_idx").on(t.status),
    // One re-run per report: the database refuses a second one, even with parallel requests.
    uniqueIndex("reports_one_rerun").on(t.parentReportId).where(sql`${t.source} = 'rerun'`),
  ],
);

export type ReportProgress = {
  step: string;
  done: number;
  total: number;
  messages: { at: string; text: string }[];
};

export const prompts = pgTable(
  "prompts",
  {
    id: id(),
    reportId: uuid("report_id").notNull(),
    text: text("text").notNull(),
    intent: text("intent").notNull(),
    position: integer("position").notNull(),
    userEdited: boolean("user_edited").notNull().default(false),
  },
  (t) => [index("prompts_report_idx").on(t.reportId)],
);

export const engineRuns = pgTable(
  "engine_runs",
  {
    id: id(),
    reportId: uuid("report_id").notNull(),
    promptId: uuid("prompt_id").notNull(),
    engine: text("engine").notNull(),
    run: integer("run").notNull(),
    ok: boolean("ok").notNull(),
    noResult: boolean("no_result").notNull().default(false),
    answerText: text("answer_text"),
    citations: jsonb("citations"),
    model: text("model"),
    collectedVia: text("collected_via"),
    latencyMs: integer("latency_ms"),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull().default("0"),
    error: text("error"),
    extraction: jsonb("extraction"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("engine_runs_unique").on(t.reportId, t.promptId, t.engine, t.run),
    index("engine_runs_report_idx").on(t.reportId),
  ],
);

export const costLedger = pgTable(
  "cost_ledger",
  {
    id: id(),
    reportId: uuid("report_id"),
    orderId: uuid("order_id"),
    provider: text("provider").notNull(),
    operation: text("operation").notNull(),
    units: numeric("units", { precision: 14, scale: 4 }),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6 }).notNull(),
    category: text("category").notNull().default("direct_product"), // direct_product | marketing | fixed
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("cost_ledger_created_idx").on(t.createdAt)],
);

export const prospects = pgTable("prospects", {
  id: id(),
  domain: text("domain").notNull(),
  companyName: text("company_name"),
  contactName: text("contact_name"),
  contactEmail: text("contact_email"),
  segment: text("segment"),
  source: text("source"),
  teaserReportId: uuid("teaser_report_id"),
  status: text("status").notNull().default("new"),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  personalization: jsonb("personalization"),
  notes: text("notes"),
  createdAt: createdAt(),
});

export const events = pgTable(
  "events",
  {
    id: id(),
    name: text("name").notNull(),
    reportId: uuid("report_id"),
    props: jsonb("props"),
    createdAt: createdAt(),
  },
  (t) => [index("events_name_idx").on(t.name, t.createdAt)],
);

export const magicLinks = pgTable("magic_links", {
  id: id(),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull(),
  /** What the link does when used, e.g. { kind: "trial", domain } creates the trial agency on first use. */
  payload: jsonb("payload"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: createdAt(),
});

/**
 * Rate-limit counters, and also permanent markers. NEVER purge rows by age: bc:<campaign>:* rows are the launch
 * broadcast's once-per-person claims and bclock:* its lock (lib/broadcast.ts); other keys hold one-time notices.
 */
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});

/** Public "Who AI recommends for <category>" pages, each backed by a leaderboard-kind report. */
export const leaderboards = pgTable("leaderboards", {
  id: id(),
  slug: text("slug").notNull().unique(),
  category: text("category").notNull(), // shown on the page and used for neutral buyer questions
  seedDomain: text("seed_domain").notNull(),
  reportId: uuid("report_id"),
  prevReportId: uuid("prev_report_id"), // previous snapshot, for month-over-month change
  published: boolean("published").notNull().default(false),
  notes: text("notes"), // hand-written analysis shown on the page
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** People who unsubscribed from follow-up emails. Checked before every non-transactional send. */
export const emailOptouts = pgTable("email_optouts", {
  email: text("email").primaryKey(),
  createdAt: createdAt(),
});

/**
 * Friend referrals: one row per friend's first purchase made through a buyer's /invite link. The referrer earns a free
 * re-run once the friend's order is past the refund window (grant_after). status: pending | void | capped | redeemed.
 */
export const referralRewards = pgTable(
  "referral_rewards",
  {
    id: id(),
    referrerCustomerId: uuid("referrer_customer_id").notNull(),
    orderId: uuid("order_id").notNull().unique(),
    status: text("status").notNull().default("pending"),
    grantAfter: timestamp("grant_after", { withTimezone: true }).notNull(),
    redeemedReportId: uuid("redeemed_report_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("referral_rewards_referrer_idx").on(t.referrerCustomerId, t.createdAt),
    // One reward pays for one re-run: parallel "Use it" clicks can't spend two rewards on the same child.
    uniqueIndex("referral_rewards_redeemed_report_uq").on(t.redeemedReportId).where(sql`${t.redeemedReportId} is not null`),
  ],
);

/**
 * Report-credit licenses (lib/licenses): one payment for N reports of one tier, redeemable any time on any website
 * with a key (WTL-XXXX-XXXX-XXXX-XXXX). Only the key's SHA-256 and its last 4 characters are stored; the full key is shown
 * once and emailed. `order_id` is the purchase (unique, so a repeated webhook issues one license). status: active | void.
 * `removed` = unused reports taken back by partial refunds (a delta target, so repeated refund events never take twice).
 */
export const licenses = pgTable("licenses", {
  id: id(),
  keyHash: text("key_hash").notNull().unique(),
  keyLast4: text("key_last4").notNull(),
  tier: text("tier").notNull(), // snapshot | pro
  total: integer("total").notNull(),
  remaining: integer("remaining").notNull(),
  removed: integer("removed").notNull().default(0),
  email: text("email"),
  orderId: uuid("order_id").notNull().unique(),
  status: text("status").notNull().default("active"),
  note: text("note"),
  createdAt: createdAt(),
});

/** One row per report run with a license credit. report_id is unique: one report never spends two credits. */
export const licenseRedemptions = pgTable(
  "license_redemptions",
  {
    id: id(),
    licenseId: uuid("license_id").notNull(),
    reportId: uuid("report_id").notNull().unique(),
    email: text("email"),
    createdAt: createdAt(),
  },
  (t) => [index("license_redemptions_license_idx").on(t.licenseId, t.createdAt)],
);
