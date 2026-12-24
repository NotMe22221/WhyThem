import { afterEach, describe, expect, it, vi } from "vitest";
import { pdfCacheProfile, pdfVersion } from "@/lib/pdf/version";
import { fetchPdfImage } from "@/lib/pdf/report";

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
  afterEach(() => vi.unstubAllGlobals());

  it("caches for weeks when there is no logo to fetch, or the logo was fetched", () => {
    expect(pdfCacheProfile(undefined, undefined)).toBe("weeks");
    expect(pdfCacheProfile(null, undefined)).toBe("weeks");
    expect(pdfCacheProfile("https://agency.example/logo.png", { data: Buffer.from("x"), format: "png" })).toBe("weeks");
  });

  it("caches briefly when the agency logo fetch failed, so the next download retries it", async () => {
    const url = "https://agency.example/logo.png";
    for (const fail of [
      () => Promise.resolve(new Response("down", { status: 503, headers: { "content-type": "text/plain" } })),
      () => Promise.resolve(new Response("<html>", { status: 200, headers: { "content-type": "text/html" } })),
      () => Promise.reject(new DOMException("The operation timed out.", "TimeoutError")),
    ]) {
      vi.stubGlobal("fetch", vi.fn(fail));
      const logo = await fetchPdfImage(url);
      expect(logo).toBeUndefined();
      expect(pdfCacheProfile(url, logo)).toBe("minutes");
    }
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(new Uint8Array([137, 80, 78, 71]), { headers: { "content-type": "image/png" } }))));
    const logo = await fetchPdfImage(url);
    expect(logo?.format).toBe("png");
    expect(pdfCacheProfile(url, logo)).toBe("weeks");
  });
});
