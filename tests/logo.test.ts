import { describe, expect, it } from "vitest";
import { compactLogo } from "@/lib/pipeline/site";

const head = (status: number, length?: number) => (async () => new Response(null, { status, headers: length != null ? { "content-length": String(length) } : {} })) as unknown as typeof fetch;
const favicon = "https://www.google.com/s2/favicons?domain=acme.com&sz=128";

describe("compactLogo", () => {
  it("keeps a small brand logo", async () => {
    expect(await compactLogo("https://media.brand.dev/x.png", "acme.com", head(200, 4000))).toBe("https://media.brand.dev/x.png");
  });
  it("swaps a heavy 512 px logo for the 128 px favicon", async () => {
    expect(await compactLogo("https://media.brand.dev/x.png", "acme.com", head(200, 49188))).toBe(favicon);
  });
  it("falls back to the favicon when there is no logo, it isn't https, or it 404s", async () => {
    expect(await compactLogo(undefined, "acme.com", head(200, 1))).toBe(favicon);
    expect(await compactLogo("http://x/logo.png", "acme.com", head(200, 1))).toBe(favicon);
    expect(await compactLogo("https://media.brand.dev/x.png", "acme.com", head(404))).toBe(favicon);
  });
  it("keeps the brand logo when the size is unknown or the check fails", async () => {
    expect(await compactLogo("https://media.brand.dev/x.png", "acme.com", head(200))).toBe("https://media.brand.dev/x.png");
    const boom = (async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await compactLogo("https://media.brand.dev/x.png", "acme.com", boom)).toBe("https://media.brand.dev/x.png");
  });
});
