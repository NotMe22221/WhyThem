/**
 * Honest urgency, the pure parts: the price ladder (real next prices, guard rails, earlier steps from replayed sales),
 * countdown text, the launch deal's window and its head script, the price-hold rules and the price-rise email rules.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));

import { LADDER, ladderLine, ladderView, replayHistory, slotPrices } from "@/lib/ladder";
import { leftText, shortWhen } from "@/lib/countdown";
import { LAUNCH_DEAL, PROMOS, dealLive, promo } from "@/lib/promos";
import { phHeadScript } from "@/lib/site";
import { activeHold, heldOrLive, heldPriceFor, holdUntilUtc, holdsOf, newHold } from "@/lib/price-hold";
import { duePriceRise, lastSeenPrices, priceRiseEmail, priceRiseKey } from "@/lib/nurture";
import { DEAL_LINE } from "@/components/PhDeal";
import { PRICE_GRACE_MS } from "@/lib/money";

const D = 864e5;

describe("price ladder", () => {
  it("at the start: 10 of 10 left, then the next two real prices, nothing sold shown", () => {
    const v = ladderView({ snapshot: 0, pro: 0, dfy: 0 }, "pro");
    expect(v).toMatchObject({ priceCents: 4900, left: 10, next: [7900, 10900], earlier: [], moreEarlier: 0 });
    expect(ladderLine(v)).toBe("10 of 10 left at $49, then $79, then $109");
  });

  it("earlier steps show the prices they really sold at (replayed with the guard rails of the time)", () => {
    // 10 Snapshots sold while Pro had no sales: the Snapshot's second batch was held at $19 (Pro $49 - $30), not $39.
    const orders = [...Array(10).fill({ tier: "snapshot" }), ...Array(5).fill({ tier: "snapshot" }), ...Array(10).fill({ tier: "pro" }), ...Array(5).fill({ tier: "snapshot" })];
    const h = replayHistory(orders);
    expect(h.snapshot[0]).toEqual({ lo: 900, hi: 900 });
    // Step 1 sold 5 at the held $19, then 5 at $39 once Pro moved to $79.
    expect(h.snapshot[1]).toEqual({ lo: 1900, hi: 3900 });
    expect(h.pro[0]).toEqual({ lo: 4900, hi: 4900 });
    const v = ladderView({ snapshot: 20, pro: 10, dfy: 0 }, "snapshot", h);
    expect(v.earlier.map((s) => [s.lo, s.hi])).toEqual([
      [900, 900],
      [1900, 3900],
    ]);
  });

  it("next prices are exactly what slotPrices will charge, guard rails included", () => {
    for (const sold of [
      { snapshot: 0, pro: 0, dfy: 0 },
      { snapshot: 9, pro: 0, dfy: 0 },
      { snapshot: 25, pro: 13, dfy: 4 },
      { snapshot: 3, pro: 47, dfy: 0 },
      { snapshot: 0, pro: 150, dfy: 2 },
    ]) {
      for (const tier of ["snapshot", "pro", "dfy"] as const) {
        const v = ladderView(sold, tier);
        expect(v.priceCents).toBe(slotPrices(sold)[tier].priceCents);
        const step = Math.floor(sold[tier] / 10);
        v.next.forEach((p, i) => expect(p).toBe(slotPrices({ ...sold, [tier]: (step + i + 1) * 10 })[tier].priceCents));
        // Next prices only ever go up, and never past the cap.
        expect([v.priceCents, ...v.next]).toEqual([...new Set([v.priceCents, ...v.next])].sort((a, b) => a - b));
        expect(Math.max(...v.next, 0)).toBeLessThanOrEqual(LADDER.MAX_CENTS);
      }
    }
  });

  it("a price held by a guard rail or the cap promises nothing", () => {
    // Snapshot at its second step while Pro hasn't moved: held at $19, no "N left".
    const held = ladderView({ snapshot: 12, pro: 0, dfy: 0 }, "snapshot");
    expect(held).toMatchObject({ priceCents: 1900, left: null, next: [] });
    expect(ladderLine(held)).toBeNull();
    const capped = ladderView({ snapshot: 0, pro: 200, dfy: 0 }, "pro");
    expect(capped).toMatchObject({ priceCents: 50000, left: null, next: [], capped: true });
    // Near the cap: the last real step is the cap itself, never past it.
    expect(ladderView({ snapshot: 0, pro: 140, dfy: 0 }, "pro").next).toEqual([49900, 50000]);
    expect(ladderView({ snapshot: 0, pro: 150, dfy: 0 }, "pro").next).toEqual([50000]);
  });

  it("only the last two finished steps are drawn; the rest are counted", () => {
    const h = replayHistory(Array(43).fill({ tier: "pro" }));
    const v = ladderView({ snapshot: 0, pro: 43, dfy: 0 }, "pro", h);
    expect(v.earlier.map((s) => s.index)).toEqual([2, 3]);
    expect(v.moreEarlier).toBe(2);
    expect(v.left).toBe(7);
  });
});

describe("countdowns", () => {
  it("shows the real time left, nothing once it has passed", () => {
    expect(leftText(0)).toBeNull();
    expect(leftText(-5)).toBeNull();
    expect(leftText(30e3)).toBe("under a minute");
    expect(leftText(12 * 60e3)).toBe("12 min");
    expect(leftText(47 * 3600e3 + 5 * 60e3)).toBe("47h 05m");
    expect(leftText(2 * D + 4 * 3600e3)).toBe("2d 4h");
  });
  it("formats deadlines in a given zone", () => {
    expect(shortWhen("2027-01-01T08:00:00Z", "America/Los_Angeles")).toBe("Fri Jan 1, 12:00am");
    expect(shortWhen("2026-12-27T15:41:00Z", "UTC")).toBe("Sun Dec 27, 3:41pm");
    expect(holdUntilUtc("2026-12-27T15:41:00Z")).toBe("Sunday, December 27 at 3:41pm UTC");
  });
  it("checkout's grace line prints the real PRICE_GRACE_MS", () => {
    expect(PRICE_GRACE_MS / 60_000).toBe(30);
  });
});

describe("Product Hunt launch deal", () => {
  const deal = promo(LAUNCH_DEAL);
  it("is HUNTED, 25% off, 100 uses, expiring at Jan 1 12am PT", () => {
    expect(deal).toMatchObject({ code: "HUNTED", percentOff: 25, maxRedemptions: 100, expiresAt: "2027-01-01T08:00:00Z", startsAt: "2026-12-29T08:01:00Z" });
    expect(DEAL_LINE).toBe("Product Hunt launch deal: 25% off with code HUNTED until Fri Jan 1, 12am PT");
  });
  it("shows only inside its real window", () => {
    expect(dealLive(deal, Date.parse("2026-12-25T12:00:00Z"))).toBe(false);
    expect(dealLive(deal, Date.parse("2026-12-29T08:00:59Z"))).toBe(false);
    expect(dealLive(deal, Date.parse("2026-12-29T08:01:00Z"))).toBe(true);
    expect(dealLive(deal, Date.parse("2026-12-31T23:59:59Z"))).toBe(true);
    expect(dealLive(deal, Date.parse("2027-01-01T07:59:59Z"))).toBe(true);
    expect(dealLive(deal, Date.parse("2027-01-01T08:00:00Z"))).toBe(false);
    // Undated codes are never "live deals".
    expect(PROMOS.filter((p) => p.code !== LAUNCH_DEAL).some((p) => dealLive(p, Date.parse("2026-12-30T00:00:00Z")))).toBe(false);
  });
  it("the head script marks <html data-deal> only inside the deal window (and only with the bar)", () => {
    const run = (now: string, dismissed = false) => {
      const attrs: Record<string, string> = {};
      const Date_ = { now: () => Date.parse(now) };
      const localStorage = { getItem: (k: string) => (dismissed && k === "wt_ph_dismissed" ? "1" : null) };
      const document = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
      new Function("Date", "localStorage", "document", phHeadScript())(Date_, localStorage, document);
      return "data-deal" in attrs;
    };
    expect(run("2026-12-28T12:00:00Z")).toBe(false);
    expect(run("2026-12-29T08:00:30Z")).toBe(false);
    expect(run("2026-12-29T08:01:00Z")).toBe(true);
    expect(run("2026-12-31T20:00:00Z")).toBe(true);
    expect(run("2026-12-31T20:00:00Z", true)).toBe(false);
    expect(run("2027-01-01T08:00:00Z")).toBe(false);
  });
});

describe("price holds (pure)", () => {
  const t0 = Date.parse("2026-12-25T15:41:00Z");
  const h = newHold("check", { snapshot: 900, pro: 4900 }, t0);
  it("lasts exactly 48 hours", () => {
    expect(h.expiresAt).toBe("2026-12-27T15:41:00.000Z");
    expect(activeHold({ priceHolds: [h] }, t0)).toEqual(h);
    expect(activeHold({ priceHolds: [h] }, Date.parse(h.expiresAt) - 1)).toEqual(h);
    expect(activeHold({ priceHolds: [h] }, Date.parse(h.expiresAt))).toBeNull();
  });
  it("is charged only when lower than the live price, and only for Snapshot or Pro", () => {
    expect(heldPriceFor(h, "pro", 7900)).toBe(4900);
    expect(heldPriceFor(h, "pro", 4900)).toBeNull();
    expect(heldPriceFor(h, "pro", 3900)).toBeNull();
    expect(heldPriceFor(h, "snapshot", 3900)).toBe(900);
    expect(heldPriceFor(h, "dfy", 99999)).toBeNull();
    expect(heldPriceFor(null, "pro", 7900)).toBeNull();
    expect(heldOrLive(h, { snapshot: 900, pro: 7900 })).toEqual({ snapshot: 900, pro: 4900 });
  });
  it("ignores malformed or forged-looking entries", () => {
    expect(holdsOf({ priceHolds: [{ key: "check", heldAt: "x", expiresAt: h.expiresAt, cents: { snapshot: 900, pro: 4900 } }] })).toEqual([]);
    expect(holdsOf({ priceHolds: [{ ...h, cents: { snapshot: 0, pro: 4900 } }] })).toEqual([]);
    expect(holdsOf({ priceHolds: "nope" })).toEqual([]);
    expect(holdsOf(null)).toEqual([]);
  });
});

describe("price-rise emails (pure)", () => {
  const now = Date.parse("2026-12-30T12:00:00Z");
  const checked = now - 2 * D;
  const seen = { snapshot: 900, pro: 4900 };
  it("due once per step when a live price is above what the lead saw, Pro first", () => {
    expect(duePriceRise(seen, { snapshot: 900, pro: 4900 }, new Map(), now, checked)).toBeNull();
    expect(duePriceRise(seen, { snapshot: 900, pro: 7900 }, new Map(), now, checked)).toEqual({ tier: "pro", key: "price_rise:pro:1", oldCents: 4900, newCents: 7900 });
    expect(duePriceRise(seen, { snapshot: 3900, pro: 7900 }, new Map(), now, checked)?.tier).toBe("pro");
    const sentPro = new Map([["price_rise:pro:1", now - 2 * D]]);
    expect(duePriceRise(seen, { snapshot: 3900, pro: 7900 }, sentPro, now, checked)).toMatchObject({ tier: "snapshot", key: "price_rise:snapshot:1" });
    expect(duePriceRise(seen, { snapshot: 900, pro: 7900 }, sentPro, now, checked)).toBeNull();
    // The next step is a new email.
    expect(duePriceRise(seen, { snapshot: 900, pro: 10900 }, sentPro, now, checked)?.key).toBe("price_rise:pro:2");
  });
  it("keeps the one-email-a-day gap and the 14-day window", () => {
    expect(duePriceRise(seen, { snapshot: 900, pro: 7900 }, new Map([["tips1", now - 3600e3]]), now, checked)).toBeNull();
    expect(duePriceRise(seen, { snapshot: 900, pro: 7900 }, new Map([["tips1", now - D]]), now, checked)).not.toBeNull();
    expect(duePriceRise(seen, { snapshot: 900, pro: 7900 }, new Map(), now, now - 14 * D)).toBeNull();
    expect(duePriceRise(seen, { snapshot: 900, pro: 7900 }, new Map(), now, now - 13.9 * D)).not.toBeNull();
  });
  it("keys by where the new price sits on the ladder", () => {
    expect(priceRiseKey("pro", 4900)).toBe("price_rise:pro:0");
    expect(priceRiseKey("pro", 10900)).toBe("price_rise:pro:2");
    expect(priceRiseKey("snapshot", 3900)).toBe("price_rise:snapshot:1");
  });
  it("the lead's last-seen price is their newest hold", () => {
    const a = newHold("check", { snapshot: 900, pro: 4900 }, now - 5 * D);
    const b = newHold("price_rise:pro:1", { snapshot: 900, pro: 4900 }, now - D);
    expect(lastSeenPrices({ priceHolds: [b, a] }, { snapshot: 1, pro: 1 })).toEqual({ snapshot: 900, pro: 4900 });
    expect(lastSeenPrices(null, { snapshot: 900, pro: 7900 })).toEqual({ snapshot: 900, pro: 7900 });
  });
  it("states the old and new price and the hold's real expiry", () => {
    const hold = newHold("price_rise:pro:1", { snapshot: 900, pro: 4900 }, now);
    const e = priceRiseEmail({ tier: "pro", key: "price_rise:pro:1", oldCents: 4900, newCents: 7900 }, hold, { domain: "acme.com", resultsUrl: "https://r", checkoutUrl: "https://c" });
    expect(e.subject).toBe("The Pro price just went up (yours is held for 48 hours)");
    expect(e.text).toContain("When you ran your free check on acme.com, the Pro Report was $49. It's now $79 for new orders");
    expect(e.text).toContain("Your price is held: Pro Report $49 · Snapshot $9 until Friday, January 1 at 12:00pm UTC.");
    expect(e.text).toContain("https://c");
  });
});
