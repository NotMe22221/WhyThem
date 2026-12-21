/** fetch with timeout + retries on 429/5xx. Never used for user-supplied hosts without `safeFetch`. */
export async function fetchJson<T = unknown>(
  url: string,
  init: RequestInit & { timeoutMs?: number; retries?: number } = {},
): Promise<{ ok: boolean; status: number; data: T | null; headers: Headers | null; error?: string }> {
  const { timeoutMs = 90_000, retries = 2, ...rest } = init;
  let lastErr = "";
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...rest, signal: ctrl.signal });
      const text = await res.text();
      let data: T | null = null;
      try {
        data = text ? (JSON.parse(text) as T) : null;
      } catch {
        data = null;
      }
      if (res.ok) return { ok: true, status: res.status, data, headers: res.headers };
      lastErr = `HTTP ${res.status}: ${text.slice(0, 300)}`;
      if (res.status !== 429 && res.status < 500) {
        return { ok: false, status: res.status, data, headers: res.headers, error: lastErr };
      }
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    } finally {
      clearTimeout(t);
    }
    await sleep(800 * 2 ** attempt + Math.random() * 400);
  }
  return { ok: false, status: 0, data: null, headers: null, error: lastErr };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PRIVATE_HOST =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|.*\.local$|.*\.internal$)/i;

/** Fetch a public URL from a user-supplied domain (SSRF-guarded, size-capped). */
export async function safeFetchText(
  url: string,
  timeoutMs = 10_000,
  maxBytes = 2_000_000,
): Promise<{ ok: boolean; status: number; text: string; headers?: Headers }> {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || PRIVATE_HOST.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) {
      return { ok: false, status: 0, text: "" };
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(u, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "user-agent": "Mozilla/5.0 (compatible; WhyThemBot/1.0; +https://whythem.ai/bot)" },
    });
    const reader = res.body?.getReader();
    let received = 0;
    const chunks: Uint8Array[] = [];
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.byteLength;
        chunks.push(value);
        if (received > maxBytes) {
          await reader.cancel();
          break;
        }
      }
    }
    clearTimeout(t);
    const text = new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
    return { ok: res.ok, status: res.status, text, headers: res.headers };
  } catch {
    return { ok: false, status: 0, text: "" };
  }
}

/** Simple async semaphore per key, to respect provider concurrency limits within one instance. */
const sems = new Map<string, { active: number; queue: (() => void)[] }>();
export async function withSlot<T>(key: string, max: number, fn: () => Promise<T>): Promise<T> {
  let s = sems.get(key);
  if (!s) sems.set(key, (s = { active: 0, queue: [] }));
  if (s.active >= max) await new Promise<void>((r) => s!.queue.push(r));
  s.active++;
  try {
    return await fn();
  } finally {
    s.active--;
    s.queue.shift()?.();
  }
}
