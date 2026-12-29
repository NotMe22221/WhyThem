import "server-only";
import { env } from "@/lib/env";
import { LAUNCH_DEAL, PROMOS } from "@/lib/promos";

/** Public contact details (footer, legal pages, marketing emails). Set SUPPORT_EMAIL and POSTAL_ADDRESS in the environment. */
const from = env.EMAIL_FROM.match(/<([^>]+)>/)?.[1] ?? env.EMAIL_FROM;
export const SUPPORT_EMAIL: string | null = env.SUPPORT_EMAIL ?? (from.includes("example.com") ? null : from);
/** Required in commercial emails (CAN-SPAM). Follow-up emails are not sent until it is set. */
export const POSTAL_ADDRESS: string | null = env.POSTAL_ADDRESS?.trim() || null;

/**
 * Product Hunt launch. Set PRODUCT_HUNT_URL (the launch page, https://www.producthunt.com/…) on Dec 29 and redeploy:
 * the layout then shows a dismissible bar while now is inside PH_WINDOW. Empty by default, so nothing shows. The bar
 * never shows vote counts or asks for upvotes, and white-label pages hide it with the rest of the site chrome.
 * A Product Hunt launch day is one Pacific day (Dec 29, 08:00 to 08:00 UTC): the bar says "live today" only until
 * dayEnd, then "We launched on Product Hunt on December 29" until the window ends.
 */
export const PRODUCT_HUNT_URL: string | null = phUrl(process.env.PRODUCT_HUNT_URL ?? "https://www.producthunt.com/products/whythem");
export const PH_WINDOW = { start: "2026-12-29T08:00:00Z", dayEnd: "2026-12-30T08:00:00Z", end: "2027-01-02T08:00:00Z" } as const;
type PhWindow = { start: string; dayEnd: string; end: string };

/** Only a Product Hunt address over https, so a typo can't send launch-day visitors somewhere else. */
export function phUrl(raw: string | undefined | null): string | null {
  const v = raw?.trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && /^(www\.)?producthunt\.com$/i.test(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Which bar shows at `now`: "today" on launch day, "after" for the rest of the window, null outside it (end exclusive). */
export function phPhase(now: number, w: PhWindow = PH_WINDOW): "today" | "after" | null {
  if (now < Date.parse(w.start) || now >= Date.parse(w.end)) return null;
  return now < Date.parse(w.dayEnd) ? "today" : "after";
}

/** True while `now` is inside the launch window (start inclusive, end exclusive). */
export function phLive(now: number, w: PhWindow = PH_WINDOW): boolean {
  return phPhase(now, w) !== null;
}

/** localStorage key that remembers a dismissed launch bar. */
export const PH_DISMISS_KEY = "wt_ph_dismissed";

/**
 * Head script: marks <html data-ph="today|after"> before first paint when the bar should show (inside the window, not
 * dismissed), so the bar takes its space from the start and shows the right line. Mirrors phPhase().
 */
export function phHeadScript(w: PhWindow = PH_WINDOW, deal: { startsAt?: string; expiresAt?: string } | undefined = PROMOS.find((p) => p.code === LAUNCH_DEAL)): string {
  const a = Date.parse(w.start);
  const d = Date.parse(w.dayEnd);
  const b = Date.parse(w.end);
  // The launch deal line shows only inside the deal's own window (mirrors dealLive in lib/promos.ts).
  const ds = deal?.startsAt ? Date.parse(deal.startsAt) : NaN;
  const de = deal?.expiresAt ? Date.parse(deal.expiresAt) : NaN;
  const dealPart = Number.isFinite(ds) && Number.isFinite(de) ? `if(n>=${ds}&&n<${de})h.setAttribute("data-deal","");` : "";
  return `try{var n=Date.now(),h=document.documentElement;if(n>=${a}&&n<${b}&&!localStorage.getItem(${JSON.stringify(PH_DISMISS_KEY)})){h.setAttribute("data-ph",n<${d}?"today":"after");${dealPart}}}catch(e){}`;
}
