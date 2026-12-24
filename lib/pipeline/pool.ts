/**
 * Runs `fn` over `items` with up to `concurrency` workers pulling from a shared queue.
 *
 * - A worker starts a new item only while `canStart(isFirstItemOfThisWorker)` is true (time budget).
 * - When any worker throws, every other worker stops taking new items (`state.aborted`), and the pool
 *   waits for all items already in flight to finish before rethrowing the first error. Callers can
 *   therefore release their run lock knowing no paid call is still running in the background.
 *
 * Returns how many items were started (so `started < items.length` means the budget ran out).
 */
export async function runPool<T>(
  items: readonly T[],
  concurrency: number,
  canStart: (first: boolean) => boolean,
  fn: (item: T, state: { aborted: boolean }) => Promise<void>,
): Promise<number> {
  const state = { aborted: false };
  let idx = 0;
  const worker = async () => {
    let first = true;
    while (!state.aborted && idx < items.length && canStart(first)) {
      first = false;
      const item = items[idx++];
      try {
        await fn(item, state);
      } catch (e) {
        state.aborted = true;
        throw e;
      }
    }
  };
  const n = Math.min(concurrency, Math.max(1, items.length));
  const settled = await Promise.allSettled(Array.from({ length: n }, worker));
  const failure = settled.find(
    (x): x is PromiseRejectedResult => x.status === "rejected",
  );
  if (failure) throw failure.reason;
  return idx;
}

/**
 * Whether a finished engine call should be stored as an engine_run. A stored run counts as done, so
 * the resumed attempt never asks that question again. After the pool aborted, a failed call skipped
 * its retries; storing it would turn a transient error into a permanent gap in a paid report, so it
 * is left out and the next attempt asks again. Answers and "no result" outcomes are always kept.
 */
export function shouldStoreRun(res: { ok: boolean; noResult?: boolean }, aborted: boolean) {
  return res.ok || !!res.noResult || !aborted;
}
