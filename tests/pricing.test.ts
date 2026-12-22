import { describe, expect, it } from "vitest";
import { LAUNCH, PRO_LIST_CENTS, dollars, launchActive, proPriceCents } from "@/lib/pricing";

describe("launch pricing", () => {
  it("is $99 before the deadline", () => {
    expect(proPriceCents(Date.parse("2026-12-22T12:00:00Z"))).toBe(9900);
    expect(launchActive(LAUNCH.endsAt - 1)).toBe(true);
  });
  it("ends at 23:59:59 Pacific on Jan 15", () => {
    // 23:59 PST on Jan 15 = 07:59 UTC on Jan 16
    expect(proPriceCents(Date.parse("2027-01-16T07:59:00Z"))).toBe(9900);
    expect(proPriceCents(Date.parse("2027-01-16T08:00:00Z"))).toBe(PRO_LIST_CENTS);
  });
  it("formats dollars", () => {
    expect(dollars(9900)).toBe("$99");
    expect(dollars(4990)).toBe("$49.90");
  });
});
