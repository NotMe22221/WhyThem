/**
 * Which compact chrome a page gets on phones (see APP_CHROME_SCRIPT in app/layout.tsx, which applies the same rule
 * before first paint, and globals.css "App chrome"):
 * - "checkout": no action, "Secure checkout by Stripe";
 * - "owner": a report or plan opened with its owner link (?t=), or the owner's referral page: no action;
 * - "guest": other report, plan and report-link pages: "Free check";
 * - null: every other page keeps the full header and footer.
 * Kept in step with the head script by tests/first-answers.test.ts.
 */
export type AppChrome = "checkout" | "owner" | "guest" | null;

export function appChrome(pathname: string, search: string): AppChrome {
  const m = pathname.match(/^\/(r|p|checkout|refer|reports)(\/|$)/);
  if (!m) return null;
  if (m[1] === "checkout") return "checkout";
  return m[1] === "refer" || ((m[1] === "r" || m[1] === "p") && /[?&]t=/.test(search)) ? "owner" : "guest";
}

/** Re-applies the rule after a client-side navigation (the head script only runs on a full page load). */
export function applyAppChrome(pathname: string, search: string) {
  const v = appChrome(pathname, search);
  const html = document.documentElement;
  if (v) html.setAttribute("data-app", v);
  else html.removeAttribute("data-app");
}
