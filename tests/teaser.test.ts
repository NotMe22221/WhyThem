import { describe, expect, it } from "vitest";
import { backUrl, rateLimitCode, teaserInputFromForm, TeaserBody, TEASER_ERRORS } from "@/lib/teaser";

describe("free-check native form post", () => {
  it("reads a no-JS form post into the same shape as the JSON body", () => {
    const fd = new FormData();
    fd.set("domain", "example.com");
    fd.set("email", "");
    fd.set("company", "");
    fd.set("source", "home-bottom");
    const input = teaserInputFromForm(fd);
    expect(input).toEqual({ domain: "example.com", email: "", company: "", source: "home-bottom", consent: false });
    expect(TeaserBody.safeParse(input).success).toBe(true);
    fd.set("consent", "on");
    expect(teaserInputFromForm(fd).consent).toBe(true);
  });

  it("sends errors back to the same-origin page they came from, with the domain kept", () => {
    expect(backUrl("https://www.whythem.dev/free-ai-visibility-checker?x=1", "https://www.whythem.dev", "rate_limited", "acme.com", "organic")).toBe(
      "/free-ai-visibility-checker?check_error=rate_limited&domain=acme.com&form=organic#check",
    );
  });

  it("never redirects to another site", () => {
    expect(backUrl("https://evil.example/phish", "https://www.whythem.dev", "domain", "x")).toBe("/?check_error=domain&domain=x#check");
    expect(backUrl("not a url", "https://www.whythem.dev", "invalid", "")).toBe("/?check_error=invalid#check");
  });

  it("gives the rate-limit error a clear reason (the form adds the next step)", () => {
    expect(TEASER_ERRORS.rate_limited).toMatch(/3 free checks/);
  });

  it("names the limit that was actually hit, and never says 'tomorrow' for a rolling 24-hour window", () => {
    expect(rateLimitCode(true, true)).toBeNull();
    expect(rateLimitCode(false, true)).toBe("rate_limited");
    expect(rateLimitCode(false, false)).toBe("rate_limited");
    expect(rateLimitCode(true, false)).toBe("rate_limited_email");
    expect(TEASER_ERRORS.rate_limited_email).toMatch(/email address/);
    expect(TEASER_ERRORS.rate_limited_email).not.toMatch(/network/);
    for (const m of [TEASER_ERRORS.rate_limited, TEASER_ERRORS.rate_limited_email]) expect(m).not.toMatch(/today's|tomorrow/i);
  });
});

describe("progress polling", () => {
  it("polls every 2.5s, then backs off to 5s and 10s after failures", async () => {
    const { pollDelay, POLL_TIMEOUT_MS, RECONNECT_AFTER_FAILURES } = await import("@/lib/poll");
    expect([0, 1, 2, 3, 10].map(pollDelay)).toEqual([2500, 5000, 10000, 10000, 10000]);
    expect(POLL_TIMEOUT_MS).toBe(8000);
    expect(RECONNECT_AFTER_FAILURES).toBe(3);
  });
});
