import http from "node:http";
import zlib from "node:zlib";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isPublicAddress, safeFetch, urlProblem } from "@/lib/http";

describe("isPublicAddress", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "255.255.255.255",
    "224.0.0.1",
    "::",
    "::1",
    "[::1]",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "::127.0.0.1",
    "64:ff9b::a9fe:a9fe",
    "2002:c0a8:0101::1",
    "2001:0:4136:e378::1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "fe80::1%eth0",
    "ff02::1",
    "2001:db8::1",
    "not-an-ip",
    "",
  ])("blocks %s", (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(["93.184.216.34", "8.8.8.8", "172.32.0.1", "2606:4700::6810:84e5", "::ffff:8.8.8.8", "2002:0808:0808::1"])("allows %s", (ip) =>
    expect(isPublicAddress(ip)).toBe(true),
  );
});

describe("urlProblem", () => {
  const p = (u: string, httpsOnly = false) => urlProblem(new URL(u), httpsOnly);
  it("allows normal public URLs", () => {
    expect(p("https://example.com/")).toBeNull();
    expect(p("http://example.com:80/x")).toBeNull();
  });
  it("blocks other schemes, ports, credentials, private literals and internal names", () => {
    expect(p("ftp://example.com/")).toBe("scheme");
    expect(p("file:///etc/passwd")).toBe("scheme");
    expect(p("http://example.com/", true)).toBe("scheme");
    expect(p("http://example.com:8080/")).toBe("port");
    expect(p("http://u:p@example.com/")).toBe("credentials");
    expect(p("http://169.254.169.254/latest/meta-data/")).toBe("address");
    expect(p("http://[::ffff:127.0.0.1]/")).toBe("address");
    expect(p("http://2130706433/")).toBe("address"); // 127.0.0.1 as a number (WHATWG URL normalises it)
    expect(p("http://0x7f.1/")).toBe("address");
    expect(p("http://localhost/")).toBe("host");
    expect(p("http://metadata.google.internal/")).toBe("host");
  });
});

describe("safeFetch", () => {
  let server: http.Server;
  let base = "";
  // The test server lives on 127.0.0.1; the policy allows only that address, so any other private hop must be refused.
  const onlyLoopback = { _isAllowed: (ip: string) => ip === "127.0.0.1", _anyPort: true, _resolve: async (h: string) => [{ address: h === "rebind.test" ? "10.0.0.5" : "127.0.0.1", family: 4 }] };
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === "/ok") return res.end("hello");
      if (req.url === "/to-metadata") return res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }).end();
      if (req.url === "/to-rebind") return res.writeHead(302, { location: `http://rebind.test:${(server.address() as AddressInfo).port}/ok` }).end();
      if (req.url === "/to-ok") return res.writeHead(301, { location: "/ok" }).end();
      if (req.url === "/loop") return res.writeHead(302, { location: "/loop" }).end();
      if (req.url === "/big") return res.end(Buffer.alloc(50_000, 97));
      if (req.url === "/gzip-bomb") {
        res.writeHead(200, { "content-encoding": "gzip" });
        return res.end(zlib.gzipSync(Buffer.alloc(5_000_000, 0)));
      }
      if (req.url === "/slow") return setTimeout(() => res.end("late"), 2000);
      res.writeHead(404).end();
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("fetches an allowed URL", async () => {
    const r = await safeFetch(`${base}/ok`, onlyLoopback);
    expect(r.ok).toBe(true);
    expect(r.body.toString()).toBe("hello");
  });
  it("follows a redirect to an allowed URL", async () => {
    const r = await safeFetch(`${base}/to-ok`, onlyLoopback);
    expect(r.body.toString()).toBe("hello");
  });
  it("refuses a redirect to the metadata address", async () => {
    const r = await safeFetch(`${base}/to-metadata`, onlyLoopback);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/blocked/);
  });
  it("refuses a hostname that resolves to a private address (checked at connect time)", async () => {
    const r = await safeFetch(`${base}/to-rebind`, onlyLoopback);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/blocked/);
  });
  it("refuses loopback with the default (production) policy", async () => {
    const r = await safeFetch(`${base}/ok`, { _anyPort: true });
    expect(r.ok).toBe(false);
  });
  it("stops redirect loops", async () => {
    const r = await safeFetch(`${base}/loop`, { ...onlyLoopback, maxRedirects: 3 });
    expect(r.error).toBe("too many redirects");
  });
  it("caps the body: truncates text, fails images, and stops decompression bombs", async () => {
    expect((await safeFetch(`${base}/big`, { ...onlyLoopback, maxBytes: 1000 })).body.length).toBe(1000);
    expect((await safeFetch(`${base}/big`, { ...onlyLoopback, maxBytes: 1000, overflow: "fail" })).ok).toBe(false);
    const bomb = await safeFetch(`${base}/gzip-bomb`, { ...onlyLoopback, maxBytes: 10_000, overflow: "fail" });
    expect(bomb.ok).toBe(false);
  });
  it("gives up at the deadline", async () => {
    const r = await safeFetch(`${base}/slow`, { ...onlyLoopback, timeoutMs: 300 });
    expect(r.ok).toBe(false);
  });
  it("can require https on every hop", async () => {
    expect((await safeFetch(`${base}/ok`, { ...onlyLoopback, httpsOnly: true })).error).toMatch(/scheme/);
  });
});
