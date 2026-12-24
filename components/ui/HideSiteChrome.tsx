/** The CSS that hides WhyThem's header, footer and launch bar (everything marked "site-chrome") on white-label pages. */
export const HIDE_SITE_CHROME_CSS = ".site-chrome{display:none}";

/**
 * White-label pages: hide our chrome. With href + precedence React hoists this <style> into <head> (deduplicated by
 * href), ahead of the header, so the header never paints first when the page renders in one piece. Works from server
 * and client components, so a report that is still building (ProgressView) hides it as well as a finished one.
 */
export function HideSiteChrome() {
  return (
    <style href="wl-hide-chrome" precedence="high">
      {HIDE_SITE_CHROME_CSS}
    </style>
  );
}
