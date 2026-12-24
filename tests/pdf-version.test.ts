import { afterEach, describe, expect, it, vi } from "vitest";

// Logo downloads go through the SSRF-guarded fetch (DNS-checked), so stub that rather than global fetch.
const safeFetch = vi.hoisted(() => vi.fn());
vi.mock("@/lib/http", async (orig) => ({ ...(await orig<typeof import("@/lib/http")>()), safeFetch }));

import { pdfCacheProfile, pdfVersion } from "@/lib/pdf/version";
import { fetchPdfImage } from "@/lib/pdf/report";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const res = (ok: boolean, type: string, body: Buffer) => ({ ok, status: ok ? 200 : 503, body, headers: new Headers({ "content-type": type }) });

const base = {
  completedAt: new Date("2026-12-20T10:00:00Z"),
  whiteLabel: null,
  summary: { headline: "h", summary: "s" },
  metrics: { score: 40 },
  recommendations: [],
  fixkit: null,
};

describe("pdfVersion", () => {
  it("is stable for the same report", () => {
    expect(pdfVersion(base)).toBe(pdfVersion({ ...base, metrics: { score: 40 } }));
  });
  it("changes when the report is re-completed, re-branded or edited", () => {
    const v = pdfVersion(base);
    expect(pdfVersion({ ...base, completedAt: new Date("2026-12-21T10:00:00Z") })).not.toBe(v);
    expect(pdfVersion({ ...base, whiteLabel: { agencyName: "Acme Agency" } })).not.toBe(v);
    expect(pdfVersion({ ...base, summary: { headline: "h", summary: "edited" } })).not.toBe(v);
    expect(pdfVersion({ ...base, metrics: { score: 41 } })).not.toBe(v);
  });
});

describe("pdfCacheProfile", () => {
  afterEach(() => safeFetch.mockReset());

  it("caches for weeks when there is no logo to fetch, or the logo was fetched", () => {
    expect(pdfCacheProfile(undefined, undefined)).toBe("weeks");
    expect(pdfCacheProfile(null, undefined)).toBe("weeks");
    expect(pdfCacheProfile("https://agency.example/logo.png", { data: Buffer.from("x"), format: "png" })).toBe("weeks");
  });

  it("caches briefly when the agency logo fetch failed, so the next download retries it", async () => {
    const url = "https://agency.example/logo.png";
    for (const fail of [
      res(false, "text/plain", Buffer.from("down")),
      res(true, "text/html", Buffer.from("<html>")),
      { ok: false, status: 0, body: Buffer.alloc(0), headers: null, error: "timeout" },
    ]) {
      safeFetch.mockResolvedValueOnce(fail);
      const logo = await fetchPdfImage(url);
      expect(logo).toBeUndefined();
      expect(pdfCacheProfile(url, logo)).toBe("minutes");
    }
    safeFetch.mockResolvedValueOnce(res(true, "image/png", PNG));
    const logo = await fetchPdfImage(url);
    expect(logo?.format).toBe("png");
    expect(pdfCacheProfile(url, logo)).toBe("weeks");
  });
});
