/**
 * Launch offer: Pro Report at $99 until a real, fixed deadline, then $149.
 * Shared by server (checkout/Stripe enforce it) and client (display).
 */
export const PRO_LIST_CENTS = 14900;
export const LAUNCH = {
  proCents: 9900,
  // Jan 15 2027, 23:59:59 Pacific (PST = UTC-8)
  endsAt: Date.parse("2027-01-16T07:59:59Z"),
  label: "January 15, 2027",
};
export const launchActive = (now: number) => now < LAUNCH.endsAt;
export const proPriceCents = (now: number) => (launchActive(now) ? LAUNCH.proCents : PRO_LIST_CENTS);
export const dollars = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

/** Request-time helpers for server components (pages that render per request). */
export const currentProCents = () => proPriceCents(Date.now());
export const currentlyLaunch = () => launchActive(Date.now());
