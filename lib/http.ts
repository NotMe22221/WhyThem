import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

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

// ---------------------------------------------------------------------------------------------------------------
// SSRF-guarded fetching for user-supplied URLs (customer websites, agency logos).
// Every hop (redirects included) is checked: http(s) only, ports 80/443 only, and every address the hostname
// resolves to must be public. The connection is made to the address that was checked (custom DNS lookup), so a
// hostname can't pass the check and then resolve somewhere else (DNS rebinding).
// ---------------------------------------------------------------------------------------------------------------

const V4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, incl. cloud metadata 169.254.169.254
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
];
const V6_BLOCKED: [string, number][] = [
  ["::", 128],
  ["::1", 128],
  ["100::", 64], // discard
  ["2001::", 32], // Teredo (tunnels to arbitrary IPv4)
  ["2001:10::", 28],
  ["2001:20::", 28],
  ["2001:db8::", 32], // documentation
  ["3fff::", 20], // documentation
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["fec0::", 10], // old site-local
  ["ff00::", 8], // multicast
];
const blockList = new net.BlockList();
for (const [a, p] of V4_BLOCKED) blockList.addSubnet(a, p, "ipv4");
for (const [a, p] of V6_BLOCKED) blockList.addSubnet(a, p, "ipv6");

/** IPv6 text -> 8 numbers (handles "::" and a dotted IPv4 tail). Null if it can't be parsed. */
function v6Groups(ip: string): number[] | null {
  let s = ip.toLowerCase();
  const dotted = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const o = dotted[1].split(".").map(Number);
    if (o.some((x) => x > 255)) return null;
    s = s.slice(0, -dotted[1].length) + `${((o[0] << 8) | o[1]).toString(16)}:${((o[2] << 8) | o[3]).toString(16)}`;
  }
  const [head, tail, extra] = s.split("::");
  if (extra !== undefined) return null;
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const fill = tail !== undefined ? 8 - h.length - t.length : 0;
  if (fill < 0 || (tail === undefined && h.length !== 8)) return null;
  const g = [...h, ...Array(fill).fill("0"), ...t].map((x) => parseInt(x, 16));
  return g.length === 8 && g.every((x) => Number.isInteger(x) && x >= 0 && x <= 0xffff) ? g : null;
}
const v4From = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;

/** True only for publicly routable unicast addresses. Anything unparseable counts as not public. */
export function isPublicAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "").split("%")[0]; // brackets, IPv6 zone ids
  const fam = net.isIP(ip);
  if (fam === 4) return !blockList.check(ip, "ipv4");
  if (fam !== 6) return false;
  const g = v6Groups(ip);
  if (!g) return false;
  const zero = (from: number, to: number) => g.slice(from, to).every((x) => x === 0);
  // IPv6 forms that carry an IPv4 address: check that IPv4 address instead.
  if (zero(0, 5) && g[5] === 0xffff) return isPublicAddress(v4From(g[6], g[7])); // ::ffff:a.b.c.d (mapped)
  if (zero(0, 6)) return isPublicAddress(v4From(g[6], g[7])); // ::a.b.c.d (compat), also :: and ::1
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return isPublicAddress(v4From(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return isPublicAddress(v4From(g[1], g[2])); // 6to4
  return !blockList.check(ip, "ipv6");
}

class BlockedError extends Error {
  code = "EBLOCKED";
}

type LookupCb = (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;
type Resolver = (hostname: string) => Promise<dns.LookupAddress[]>;
const systemResolve: Resolver = (hostname) => dns.promises.lookup(hostname, { all: true, verbatim: true });

/** A DNS lookup for http(s).request that refuses hostnames with ANY non-public address. */
function guardedLookup(resolve: Resolver, isAllowed: (ip: string) => boolean) {
  return (hostname: string, options: { all?: boolean; family?: number | string }, cb: LookupCb) => {
    resolve(hostname).then(
      (addrs) => {
        if (!addrs.length || addrs.some((a) => !isAllowed(a.address))) return cb(new BlockedError(`blocked: ${hostname} resolves to a non-public address`), "");
        const fam = options?.family === 4 || options?.family === "IPv4" ? 4 : options?.family === 6 || options?.family === "IPv6" ? 6 : 0;
        const list = fam ? addrs.filter((a) => a.family === fam) : addrs;
        if (!list.length) return cb(Object.assign(new Error(`no IPv${fam} address for ${hostname}`), { code: "ENOTFOUND" }), "");
        if (options?.all) return cb(null, list);
        cb(null, list[0].address, list[0].family);
      },
      (err) => cb(err as NodeJS.ErrnoException, ""),
    );
  };
}

export type SafeFetchResult = { ok: boolean; status: number; body: Buffer; headers?: Headers; url?: string; error?: string };
export type SafeFetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  /** "truncate" (default): keep the first maxBytes. "fail": a bigger body is an error (e.g. images). */
  overflow?: "truncate" | "fail";
  maxRedirects?: number;
  /** Only allow https URLs (on every hop). */
  httpsOnly?: boolean;
  headers?: Record<string, string>;
  /** Tests only: replace DNS resolution and the address policy. */
  _resolve?: Resolver;
  _isAllowed?: (ip: string) => boolean;
  _anyPort?: boolean;
};

const UA = "Mozilla/5.0 (compatible; WhyThemBot/1.0; +https://www.whythem.dev/methodology)";

/** Check a URL before connecting: scheme, port, and IP-literal hosts. Hostnames are checked at DNS lookup. */
export function urlProblem(u: URL, httpsOnly = false, isAllowed: (ip: string) => boolean = isPublicAddress, anyPort = false): string | null {
  if (u.protocol !== "https:" && (httpsOnly || u.protocol !== "http:")) return "scheme";
  if (u.username || u.password) return "credentials";
  if (!anyPort && u.port && u.port !== "80" && u.port !== "443") return "port";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host) return "host";
  if (net.isIP(host)) return isAllowed(host) ? null : "address";
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.home\.arpa)$/i.test(host)) return "host";
  return null;
}

/** GET a user-supplied URL with the SSRF guard (every hop), a total deadline and a byte cap. Never throws. */
export async function safeFetch(url: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const { timeoutMs = 10_000, maxBytes = 2_000_000, overflow = "truncate", maxRedirects = 5, httpsOnly = false } = opts;
  const isAllowed = opts._isAllowed ?? isPublicAddress;
  const lookup = guardedLookup(opts._resolve ?? systemResolve, isAllowed);
  const deadline = Date.now() + timeoutMs;
  let current: URL;
  try {
    current = new URL(url);
  } catch {
    return { ok: false, status: 0, body: Buffer.alloc(0), error: "bad url" };
  }
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const problem = urlProblem(current, httpsOnly, isAllowed, opts._anyPort);
    if (problem) return { ok: false, status: 0, body: Buffer.alloc(0), url: current.toString(), error: `blocked (${problem})` };
    const left = deadline - Date.now();
    if (left <= 0) return { ok: false, status: 0, body: Buffer.alloc(0), error: "timeout" };
    let res: Awaited<ReturnType<typeof requestOnce>>;
    try {
      res = await requestOnce(current, { lookup, timeoutMs: left, maxBytes, overflow, headers: opts.headers });
    } catch (e) {
      return { ok: false, status: 0, body: Buffer.alloc(0), url: current.toString(), error: e instanceof Error ? e.message : String(e) };
    }
    if ([301, 302, 303, 307, 308].includes(res.status) && res.location) {
      try {
        current = new URL(res.location, current);
      } catch {
        return { ok: false, status: res.status, body: Buffer.alloc(0), error: "bad redirect" };
      }
      continue;
    }
    return { ok: res.status >= 200 && res.status < 300, status: res.status, body: res.body, headers: res.headers, url: current.toString() };
  }
  return { ok: false, status: 0, body: Buffer.alloc(0), error: "too many redirects" };
}

function requestOnce(
  u: URL,
  o: { lookup: ReturnType<typeof guardedLookup>; timeoutMs: number; maxBytes: number; overflow: "truncate" | "fail"; headers?: Record<string, string> },
): Promise<{ status: number; headers: Headers; body: Buffer; location?: string }> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      u,
      {
        method: "GET",
        agent: false, // no connection reuse: every request goes through the guarded lookup
        lookup: o.lookup as unknown as typeof dns.lookup,
        headers: { "user-agent": UA, accept: "*/*", "accept-encoding": "gzip, deflate, br", ...o.headers },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
        if (status >= 300 && status < 400 && res.headers.location) {
          clearTimeout(timer);
          res.resume();
          req.destroy();
          return resolve({ status, headers, body: Buffer.alloc(0), location: res.headers.location });
        }
        const enc = String(res.headers["content-encoding"] ?? "").toLowerCase();
        const stream: NodeJS.ReadableStream =
          enc === "gzip" || enc === "x-gzip" ? res.pipe(zlib.createGunzip()) : enc === "deflate" ? res.pipe(zlib.createInflate()) : enc === "br" ? res.pipe(zlib.createBrotliDecompress()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        const finish = (err?: Error) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          req.destroy();
          if (err) return reject(err);
          resolve({ status, headers, body: Buffer.concat(chunks) });
        };
        stream.on("data", (c: Buffer) => {
          if (done) return;
          size += c.length;
          if (size > o.maxBytes) {
            if (o.overflow === "fail") return finish(new Error("too large"));
            chunks.push(c.subarray(0, c.length - (size - o.maxBytes)));
            return finish();
          }
          chunks.push(c);
        });
        stream.on("end", () => finish());
        stream.on("error", (e: Error) => finish(e));
        res.on("error", (e: Error) => finish(e));
      },
    );
    const timer = setTimeout(() => req.destroy(new Error("timeout")), o.timeoutMs);
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    req.end();
  });
}

/** Fetch a public URL from a user-supplied domain as text (SSRF-guarded on every hop, size-capped). */
export async function safeFetchText(
  url: string,
  timeoutMs = 10_000,
  maxBytes = 2_000_000,
): Promise<{ ok: boolean; status: number; text: string; headers?: Headers }> {
  const r = await safeFetch(url, { timeoutMs, maxBytes });
  return { ok: r.ok, status: r.status, text: r.body.length ? new TextDecoder().decode(r.body) : "", headers: r.headers };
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
