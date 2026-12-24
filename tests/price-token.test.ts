import { describe, expect, it } from "vitest";
import { priceToken, shownPriceCents } from "@/lib/price-token";
import { PRICE_GRACE_MS, honouredPriceCents } from "@/lib/money";
import { signFor } from "@/lib/session";
const sign = (v: string) => signFor("admin", v); // a value signed for another purpose must never pass as a price

describe("signed checkout price token", () => {
  const now = Date.UTC(2026, 11, 29, 12);
  // Launch-day burst: 20 Snapshot sales in 25 minutes moved the live price from $9 to $69.
  const recent = 900;
  const live = 6900;

  it("honours the price the page really showed, for up to PRICE_GRACE_MS", () => {
    const t = priceToken("snapshot", 3900, now - 10 * 60_000);
    expect(shownPriceCents(t, "snapshot", now)).toBe(3900);
    expect(honouredPriceCents(shownPriceCents(t, "snapshot", now), recent, live)).toBe(3900);
    expect(shownPriceCents(priceToken("snapshot", 3900, now - PRICE_GRACE_MS - 1), "snapshot", now)).toBeUndefined();
  });

  it("charges the live price for an unsigned, forged, altered or borrowed price", () => {
    const pay = (token: string | undefined, product: "snapshot" | "pro" | "dfy" = "snapshot") => honouredPriceCents(shownPriceCents(token, product, now), recent, live);
    expect(pay(undefined)).toBe(live);
    expect(pay("price1:snapshot:900:" + now)).toBe(live); // no signature
    expect(pay(`price1:snapshot:900:${now}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`)).toBe(live); // forged signature
    const real = priceToken("snapshot", 3900, now);
    expect(pay(real.replace(":3900:", ":900:"))).toBe(live); // cents changed after signing
    expect(pay(priceToken("snapshot", 900, now), "pro")).toBe(live); // a Snapshot token can't price Pro
    expect(pay(priceToken("snapshot", 900, now + 10 * 60_000))).toBe(live); // issued in the future
    expect(pay(signFor("price", `price1:snapshot:900:${now}:x`))).toBe(live); // malformed
    expect(pay(sign(`price1:snapshot:900:${now}`))).toBe(live); // right shape, wrong purpose key
    expect(pay(sign("admin"))).toBe(live); // another signed value from the same key
  });

  it("never honours more than the live price or less than the recent one", () => {
    expect(honouredPriceCents(shownPriceCents(priceToken("snapshot", 9900, now), "snapshot", now), recent, live)).toBe(live);
    expect(honouredPriceCents(shownPriceCents(priceToken("snapshot", 500, now), "snapshot", now), recent, live)).toBe(recent);
  });
});
