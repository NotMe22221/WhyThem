/** Progress polling rules for the live progress page (pure, unit-tested in tests/teaser.test.ts). */

/** Each poll gives up after this long, so one hung request never stops polling. */
export const POLL_TIMEOUT_MS = 8_000;
/** After this many failed polls in a row, the page says it's reconnecting. */
export const RECONNECT_AFTER_FAILURES = 3;

/** Delay before the next poll: 2.5s normally, then 5s after one failure and 10s after two or more. */
export function pollDelay(consecutiveFailures: number) {
  return consecutiveFailures <= 0 ? 2_500 : consecutiveFailures === 1 ? 5_000 : 10_000;
}
