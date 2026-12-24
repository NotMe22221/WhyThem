import { z } from "zod";

/**
 * All configuration lives here. Every external key is optional so the app runs
 * locally in DEMO mode (deterministic sample engine answers) without any account.
 * In production, paid reports refuse to run with demo engines.
 */
const schema = z.object({
  NODE_ENV: z.string().default("development"),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  APP_NAME: z.string().default("WhyThem"),
  FOUNDER_NAME: z.string().default("The WhyThem team"),
  ADMIN_PASSWORD: z.string().optional(),
  ADMIN_EMAIL: z.string().optional(),
  /**
   * Root key for signed cookies and links (admin, agency, unsubscribe; one derived key per purpose).
   * REQUIRED in production, 32+ random characters (`openssl rand -base64 48`). Without it, admin and agency sign-in and
   * marketing emails fail closed. Never reuse ADMIN_PASSWORD or a Stripe secret here.
   */
  SESSION_SECRET: z.string().optional(),
  /**
   * The key unsubscribe links were signed with before SESSION_SECRET existed: the value ADMIN_PASSWORD had then (or
   * STRIPE_WEBHOOK_SECRET if no password was set). Pinned here, separate from the live ADMIN_PASSWORD, so the password
   * can be rotated without breaking those links. Only verifies old unsubscribe links, until 2027-04-01; never signs.
   */
  LEGACY_UNSUB_SECRET: z.string().optional(),

  DATABASE_URL: z.string().optional(), // Neon in production; embedded PGlite locally when absent
  PGLITE_DIR: z.string().default(".data/pglite"),

  CONTEXT_DEV_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  PERPLEXITY_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  /** Gemini model for the API engine (an alias that tracks Google's current Flash model). */
  GEMINI_MODEL: z.string().default("gemini-flash-latest"),
  DATAFORSEO_LOGIN: z.string().optional(),
  DATAFORSEO_PASSWORD: z.string().optional(),
  SERPAPI_API_KEY: z.string().optional(),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  /** Stripe product tax code (required when Stripe Managed Payments is on). Default: SaaS, business use. */
  STRIPE_TAX_CODE: z.string().default("txcd_10103001"),

  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("WhyThem <hello@example.com>"),
  SUPPORT_EMAIL: z.string().optional(),
  /** Business postal address, shown in the footer and required in marketing emails (CAN-SPAM). */
  POSTAL_ADDRESS: z.string().optional(),

  /** "auto": engines without keys use demo answers (blocked for paid reports in production). "off": never. */
  DEMO_MODE: z.enum(["auto", "off", "force"]).default("auto"),
  PROMPT_REVIEW_BEFORE_PAYMENT: z.string().default("true"),
  TEASER_DAILY_CAP: z.coerce.number().default(300),
  DAILY_SPEND_CAP_USD: z.coerce.number().default(75),
  CRON_SECRET: z.string().optional(),
  /** Friend referrals (20% off a friend's first report, a free re-run for the referrer). "off" pauses the program: no discount, no new rewards. */
  FRIEND_REFERRALS: z.string().default("on"),
});

export const env = schema.parse(process.env);

export const isProd = env.NODE_ENV === "production";
/** Kill switch for friend referrals (read per call so tests can flip it). */
export const friendReferralsOn = () => (process.env.FRIEND_REFERRALS ?? env.FRIEND_REFERRALS).trim().toLowerCase() !== "off";
/**
 * Public base URL for redirects and email links. Explicit setting wins; on Vercel fall back to the
 * production domain (or this deployment's URL on previews) so links never point at localhost.
 */
/** The one public address of the live site. Production links always use it, never a *.vercel.app host. */
export const PRODUCTION_ORIGIN = "https://www.whythem.dev";
function resolveAppUrl() {
  const explicit = env.NEXT_PUBLIC_APP_URL?.trim();
  if (process.env.VERCEL_ENV === "production") {
    // A stale NEXT_PUBLIC_APP_URL (localhost or the vercel.app host) must never leak into emails, Stripe or SEO.
    if (explicit && !/localhost|127\.0\.0\.1|\.vercel\.app/i.test(explicit)) return explicit;
    return PRODUCTION_ORIGIN;
  }
  if (explicit && !(process.env.VERCEL && /localhost|127\.0\.0\.1/.test(explicit))) return explicit;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}
export const appUrl = resolveAppUrl().replace(/\/$/, "");

export const has = {
  contextdev: !!env.CONTEXT_DEV_API_KEY,
  openai: !!env.OPENAI_API_KEY,
  anthropic: !!env.ANTHROPIC_API_KEY,
  perplexity: !!env.PERPLEXITY_API_KEY,
  gemini: !!env.GEMINI_API_KEY,
  dataforseo: !!(env.DATAFORSEO_LOGIN && env.DATAFORSEO_PASSWORD),
  serpapi: !!env.SERPAPI_API_KEY,
  stripe: !!env.STRIPE_SECRET_KEY,
  resend: !!env.RESEND_API_KEY,
};
