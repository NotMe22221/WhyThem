import "server-only";
import { env } from "@/lib/env";

/** Public contact details (footer, legal pages, marketing emails). Set SUPPORT_EMAIL and POSTAL_ADDRESS in the environment. */
const from = env.EMAIL_FROM.match(/<([^>]+)>/)?.[1] ?? env.EMAIL_FROM;
export const SUPPORT_EMAIL: string | null = env.SUPPORT_EMAIL ?? (from.includes("example.com") ? null : from);
/** Required in commercial emails (CAN-SPAM). Follow-up emails are not sent until it is set. */
export const POSTAL_ADDRESS: string | null = env.POSTAL_ADDRESS?.trim() || null;
