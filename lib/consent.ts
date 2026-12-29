/**
 * When the opt-in boxes and the privacy page started covering product news and price changes (not just the two tips
 * emails or the saved-checkout reminder). Set a little after the deploy that changed the wording went live, so everyone
 * who opted in on or after it saw the new wording. Only those people get the price-rise email or a broadcast.
 * Never move this earlier.
 */
export const PRODUCT_NEWS_CONSENT_SINCE = "2026-12-29T19:30:00Z";

/** Does an opt-in given at `consentAt` cover product news? Pure. */
export function coversProductNews(consentAt: Date | null | undefined, since: string = PRODUCT_NEWS_CONSENT_SINCE): boolean {
  return !!consentAt && consentAt.getTime() >= Date.parse(since);
}
