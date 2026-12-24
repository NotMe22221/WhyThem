import { describe, expect, it } from "vitest";
import { runPool, shouldStoreRun } from "@/lib/pipeline/pool";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("runPool", () => {
  it("runs every item when nothing fails", async () => {
    const seen: number[] = [];
    const started = await runPool([1, 2, 3, 4, 5], 2, () => true, async (n) => {
      await sleep(1);
      seen.push(n);
    });
    expect(started).toBe(5);
    expect(seen.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it("stops taking new items after a failure and waits for in-flight work before rethrowing", async () => {
    const items = Array.from({ length: 50 }, (_, i) => i);
    const started: number[] = [];
    let inFlight = 0;
    let finishedAfterThrow = false;
    const p = runPool(items, 4, () => true, async (n) => {
      started.push(n);
      inFlight++;
      if (n === 1) {
        await sleep(2);
        inFlight--;
        throw new Error("boom");
      }
      await sleep(20);
      inFlight--;
      if (n !== 1) finishedAfterThrow = true;
    });
    await expect(p).rejects.toThrow("boom");
    // Every sibling call already in flight finished before the pool rejected (lock is safe to release).
    expect(inFlight).toBe(0);
    expect(finishedAfterThrow).toBe(true);
    // Only the first batch started: no new paid call after the failure.
    expect(started.length).toBeLessThanOrEqual(4);
  });

  it("lets retry loops see the abort flag", async () => {
    const flags: boolean[] = [];
    await expect(
      runPool([0, 1], 2, () => true, async (n, state) => {
        if (n === 0) throw new Error("fail");
        await sleep(5);
        flags.push(state.aborted);
      }),
    ).rejects.toThrow("fail");
    expect(flags).toEqual([true]);
  });

  it("reports how many items started when the time budget runs out", async () => {
    let calls = 0;
    const started = await runPool([1, 2, 3, 4, 5, 6], 2, (first) => first || calls < 3, async () => {
      calls++;
    });
    expect(started).toBeLessThan(6);
    expect(started).toBeGreaterThanOrEqual(2);
  });

  it("doesn't store failures that skipped their retries because the pool aborted", async () => {
    // Mirrors runner.ts runJob: item 0 throws (DB blip); 1 and 2 time out and would have been retried;
    // 3 answers; 4 has no result. Only real outcomes become engine_runs (= done on resume).
    const stored: number[] = [];
    const outcome = (n: number) => (n === 3 ? { ok: true } : n === 4 ? { ok: false, noResult: true } : { ok: false });
    await expect(
      runPool([0, 1, 2, 3, 4], 5, () => true, async (n, state) => {
        if (n === 0) throw new Error("db blip");
        await sleep(5);
        const res = outcome(n);
        if (!shouldStoreRun(res, state.aborted)) return;
        stored.push(n);
      }),
    ).rejects.toThrow("db blip");
    expect(stored.sort()).toEqual([3, 4]);
  });

  it("stores failures normally when nothing aborted (retries already ran)", () => {
    expect(shouldStoreRun({ ok: false }, false)).toBe(true);
    expect(shouldStoreRun({ ok: false }, true)).toBe(false);
    expect(shouldStoreRun({ ok: false, noResult: true }, true)).toBe(true);
    expect(shouldStoreRun({ ok: true }, true)).toBe(true);
  });
});
