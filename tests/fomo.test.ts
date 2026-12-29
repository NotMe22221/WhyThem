/**
 * Honest urgency, the pure parts: the price ladder (real next prices, guard rails, earlier steps from replayed sales),
 * countdown text, the launch deal's window and its head script, the price-hold rules and the price-rise email rules.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {}, revalidateTag: () => {} }));

import { LADDER, ladderLine, ladderView, replayHistory, replayRises, slotPrices } from "@/lib/ladder";
import { leftText, shortWhen } from "@/lib/countdown";
import { DEAL_LEFT_SHOWN_AT, LAUNCH_DEAL, PROMOS, dealLive, dueToActivate, launchDealView, promo } from "@/lib/promos";
import { phHeadScript } from "@/lib/site";
import { activeHold, heldOrLive, heldPriceFor, holdUntilUtc, holdsOf, newHold } from "@/lib/price-hold";
import { PRICE_RISE_HOLD, duePriceRise, priceRiseEmail, priceRiseHold, priceRiseKey } from "@/lib/nurture";
import { dealLeft, dealLine } from "@/components/PhDeal";
import { PRICE_GRACE_MS } from "@/lib/money";

const D = 864e5;

describe("price ladder", () => {
  it("at the start: 10 of 10 left, then the next two real prices, nothing sold shown", () => {
    const v = ladderView({ snapshot: 0, pro: 0, dfy: 0 }, "pro");
    expect(v).toMatchObject({ priceCents: 4900, left: 10, next: [7900, 10900], earlier: [], moreEarlier: 0 });
    expect(ladderLine(v)).toBe("10 of 10 left at $49, then $79, then $109");
  });

  it("earlier steps show the list price each step had (replayed with the guard rails of the time)", () => {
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
  const at = (iso: string) => Date.parse(iso);
  const onInStripe = { active: true, expires_at: Date.parse("2027-01-01T08:00:00Z") / 1000, max_redemptions: 100, times_redeemed: 0 };
  it("is HUNTED, 25% off, 100 uses, from launch until Jan 1 12am PT", () => {
    expect(deal).toMatchObject({ code: "HUNTED", percentOff: 25, maxRedemptions: 100, expiresAt: "2027-01-01T08:00:00Z", startsAt: "2026-12-29T08:01:00Z" });
    expect(dealLine(launchDealView(deal, onInStripe, at("2026-12-29T09:00:00Z"))!)).toBe("Product Hunt launch deal: 25% off with code HUNTED until Fri Jan 1, 12am PT");
  });
  it("shows only inside its real window", () => {
    expect(dealLive(deal, at("2026-12-25T12:00:00Z"))).toBe(false);
    expect(dealLive(deal, at("2026-12-29T08:00:59Z"))).toBe(false);
    expect(dealLive(deal, at("2026-12-29T08:01:00Z"))).toBe(true);
    expect(dealLive(deal, at("2026-12-31T23:59:59Z"))).toBe(true);
    expect(dealLive(deal, at("2027-01-01T07:59:59Z"))).toBe(true);
    expect(dealLive(deal, at("2027-01-01T08:00:00Z"))).toBe(false);
    // Undated codes are never "live deals".
    expect(PROMOS.filter((p) => p.code !== LAUNCH_DEAL).some((p) => dealLive(p, at("2026-12-30T00:00:00Z")))).toBe(false);
  });
  it("the server passes it to pages only while Stripe really accepts the code", () => {
    const t = at("2026-12-30T12:00:00Z");
    expect(launchDealView(deal, onInStripe, t)).toEqual({ code: "HUNTED", percentOff: 25, startsAt: deal.startsAt, expiresAt: deal.expiresAt, left: null });
    // Not in any page before launch (not even the code), nor after expiry.
    expect(launchDealView(deal, onInStripe, at("2026-12-28T12:00:00Z"))).toBeNull();
    expect(launchDealView(deal, onInStripe, at("2026-12-29T07:58:00Z"))).toBeNull();
    expect(launchDealView(deal, onInStripe, at("2027-01-01T08:00:00Z"))).toBeNull();
    // Stripe hasn't got it, it's switched off, or it has expired there: nothing.
    expect(launchDealView(deal, null, t)).toBeNull();
    expect(launchDealView(deal, { ...onInStripe, active: false }, t)).toBeNull();
    expect(launchDealView(deal, { ...onInStripe, expires_at: t / 1000 - 60 }, t)).toBeNull();
    // Every use gone: the deal disappears from the bar, /pricing and checkout.
    expect(launchDealView(deal, { ...onInStripe, times_redeemed: 100 }, t)).toBeNull();
    expect(launchDealView(deal, { ...onInStripe, times_redeemed: 103 }, t)).toBeNull();
    // The real number left is shown only when it's low.
    expect(launchDealView(deal, { ...onInStripe, times_redeemed: 100 - DEAL_LEFT_SHOWN_AT - 1 }, t)?.left).toBeNull();
    expect(launchDealView(deal, { ...onInStripe, times_redeemed: 100 - DEAL_LEFT_SHOWN_AT }, t)?.left).toBe(DEAL_LEFT_SHOWN_AT);
    expect(launchDealView(deal, { ...onInStripe, times_redeemed: 99 }, t)?.left).toBe(1);
    const one = launchDealView(deal, { ...onInStripe, times_redeemed: 99 }, t)!;
    expect(dealLeft(one)).toBe("1 use left");
    expect(dealLeft({ ...one, left: 12 })).toBe("12 uses left");
    expect(dealLeft({ ...one, left: null })).toBeNull();
    // Local demo without Stripe: shown in its window, with no count.
    expect(launchDealView(deal, "no-stripe", t)?.left).toBeNull();
  });
  it("is switched on in Stripe once, at its start, never early or after expiry", () => {
    const off = { id: "promo_1", active: false, expires_at: Date.parse(deal.expiresAt!) / 1000, max_redemptions: 100, times_redeemed: 0, metadata: { starts_at: deal.startsAt! } };
    expect(dueToActivate(deal, off, at("2026-12-28T08:00:00Z"))).toBe(false);
    expect(dueToActivate(deal, off, at("2026-12-29T07:58:00Z"))).toBe(false);
    // The 08:00 run (a minute before the 08:01 start) switches it on, so it works from the moment the bar shows it.
    expect(dueToActivate(deal, off, at("2026-12-29T08:00:00Z"))).toBe(true);
    expect(dueToActivate(deal, off, at("2026-12-29T09:00:00Z"))).toBe(true);
    expect(dueToActivate(deal, { ...off, active: true }, at("2026-12-29T09:00:00Z"))).toBe(false);
    // Switched off by hand after it was switched on: stays off.
    expect(dueToActivate(deal, { ...off, metadata: { activated: "2026-12-29T08:00:00Z" } }, at("2026-12-29T10:00:00Z"))).toBe(false);
    expect(dueToActivate(deal, off, at("2027-01-01T08:00:00Z"))).toBe(false);
    expect(dueToActivate(deal, null, at("2026-12-29T09:00:00Z"))).toBe(false);
    // Undated codes are never touched by the cron.
    expect(dueToActivate(promo("LOST404"), { ...off, metadata: {} }, at("2026-12-29T09:00:00Z"))).toBe(false);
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
  const H = 3600e3;
  const checked = Date.parse("2026-12-29T09:00:00Z");
  const seen = { snapshot: 900, pro: 4900 };
  const before = (pro: number, snapshot = 900) => ({ snapshot, pro, dfy: Math.max(19900, pro + 10000) });
  const rise = (at: number, from: number, to: number, tier: "pro" | "snapshot" = "pro", reason: "step" | "guard" = "step") =>
    ({ tier, at, fromCents: from, toCents: to, reason, before: tier === "pro" ? before(from) : before(4900 + 3000, from) }) as const;
  const due = (rises: ReturnType<typeof rise>[], now: number, o: { sent?: Map<string, number>; config?: unknown; seen?: typeof seen; checkedAt?: number } = {}) =>
    duePriceRise({ rises, seen: o.seen ?? seen, checkedAt: o.checkedAt ?? checked, config: o.config ?? null, sent: o.sent ?? new Map(), now });

  it("replays when and why each price rose, from real paid orders", () => {
    const t0 = Date.parse("2026-12-29T10:00:00Z");
    // 10 Snapshots while Pro had no sales: its step fills, but the guard rail (Pro − $30) caps it at $19. Then 10 Pro
    // sales: Pro $49 → $79 (its step), and the Snapshot follows to $39 (the guard rail, not a Snapshot step).
    const orders = [...Array(10).fill("snapshot"), ...Array(10).fill("pro")].map((tier, i) => ({ tier, at: t0 + i * H }));
    const r = replayRises(orders);
    expect(r.filter((e) => e.tier !== "dfy")).toEqual([
      { tier: "snapshot", at: t0 + 9 * H, fromCents: 900, toCents: 1900, reason: "step", before: { snapshot: 900, pro: 4900, dfy: 19900 } },
      { tier: "snapshot", at: t0 + 19 * H, fromCents: 1900, toCents: 3900, reason: "guard", before: { snapshot: 1900, pro: 4900, dfy: 19900 } },
      { tier: "pro", at: t0 + 19 * H, fromCents: 4900, toCents: 7900, reason: "step", before: { snapshot: 1900, pro: 4900, dfy: 19900 } },
    ]);
  });

  it("goes for a fresh rise after the check, at the price from just before it", () => {
    const now = checked + 3 * 24 * H;
    const r = rise(now - 5 * H, 7900, 10900);
    expect(due([r], now)).toEqual({ rise: r, key: "price_rise:pro:2", seenCents: 4900 });
    expect(priceRiseHold(due([r], now)!, null, now)).toMatchObject({ key: PRICE_RISE_HOLD, cents: { pro: 7900, snapshot: 900 } });
  });

  it("one email and one hold per lead, ever: no chain of holds at the original price", () => {
    // Reproduces the review's chain: Pro rises every 36 hours after a $49 check.
    const steps = [7900, 10900, 13900, 16900].map((to, i) => rise(checked + (i + 1) * 36 * H, to - 3000, to));
    let config: unknown = { priceHolds: [newHold("check", seen, checked)] };
    const sent = new Map<string, number>();
    const holds: number[] = [];
    for (let now = checked; now < checked + 14 * 24 * H; now += H) {
      const d = due(
        steps.filter((s) => s.at <= now),
        now,
        { sent, config },
      );
      if (!d) continue;
      const h = priceRiseHold(d, config, now);
      config = { priceHolds: [...holdsOf(config), h] };
      sent.set(d.key, now);
      holds.push(h.cents.pro);
    }
    // Day 1.5 ($49 → $79) is covered by the check's own hold until day 2, so nothing; day 3 ($79 → $109): one hold at $79.
    expect(holds).toEqual([7900]);
  });

  it("never while an existing hold already covers the price before the rise", () => {
    const config = { priceHolds: [newHold("check", seen, checked)] };
    const during = rise(checked + 29 * H, 4900, 7900);
    expect(due([during], checked + 30 * H, { config })).toBeNull();
    // A rise while the hold was running is never emailed later, when it has run out (that would just extend it).
    expect(due([during], checked + 50 * H, { config })).toBeNull();
    // A rise after it ran out is.
    expect(due([rise(checked + 49 * H, 4900, 7900)], checked + 50 * H, { config })).not.toBeNull();
  });

  it("only for rises within the last 48 hours, after the check, and above what the check showed", () => {
    const now = checked + 5 * 24 * H;
    expect(due([rise(now - 47 * H, 4900, 7900)], now)).not.toBeNull();
    expect(due([rise(now - 49 * H, 4900, 7900)], now)).toBeNull();
    // A rise before the check: the check already showed the new price.
    expect(due([rise(checked - H, 4900, 7900)], now, { checkedAt: checked })).toBeNull();
    expect(due([rise(now - H, 4900, 7900)], now, { seen: { snapshot: 900, pro: 7900 } })).toBeNull();
  });

  it("never within a day of the check (the result email) or another email, nor after 14 days", () => {
    const r = (now: number) => [rise(now - H, 4900, 7900)];
    expect(due(r(checked + 20 * H), checked + 20 * H)).toBeNull();
    expect(due(r(checked + 25 * H), checked + 25 * H)).not.toBeNull();
    const now = checked + 3 * 24 * H;
    expect(due(r(now), now, { sent: new Map([["tips1", now - H]]) })).toBeNull();
    expect(due(r(now), now, { sent: new Map([["tips1", now - 24 * H]]) })).not.toBeNull();
    expect(due(r(checked + 14 * 24 * H), checked + 14 * 24 * H)).toBeNull();
    // Any earlier price-rise email (any product, any step) or price-rise hold: never another.
    expect(due(r(now), now, { sent: new Map([["price_rise:snapshot:1", now - 5 * 24 * H]]) })).toBeNull();
    expect(due(r(now), now, { config: { priceHolds: [newHold(PRICE_RISE_HOLD, seen, now - 10 * 24 * H)] } })).toBeNull();
  });

  it("Pro first; the Snapshot's own rise is explained by its real reason", () => {
    const now = checked + 3 * 24 * H;
    const pro = rise(now - 2 * H, 4900, 7900);
    const snap = rise(now - 2 * H, 1900, 3900, "snapshot", "guard");
    expect(due([snap, pro], now)?.rise.tier).toBe("pro");
    const d = due([snap], now, { seen: { snapshot: 1900, pro: 7900 } })!;
    const e = priceRiseEmail(d, priceRiseHold(d, null, now), { domain: "acme.com", resultsUrl: "https://r", checkoutUrl: "https://c" });
    expect(e.subject).toBe("The Snapshot price went up to $39 (yours is held for 48 hours)");
    expect(e.text).toContain("held at $19; the Pro Report's price went up, so the Snapshot's did too.");
    expect(e.text).not.toContain("step had filled");
  });

  it("keys by where the new price sits on the ladder", () => {
    expect(priceRiseKey("pro", 4900)).toBe("price_rise:pro:0");
    expect(priceRiseKey("pro", 10900)).toBe("price_rise:pro:2");
    expect(priceRiseKey("snapshot", 3900)).toBe("price_rise:snapshot:1");
  });

  it("states the real old and new price, when it moved, why, and the stored hold's real expiry", () => {
    const now = Date.parse("2026-12-30T12:00:00Z");
    const r = rise(Date.parse("2026-12-30T09:12:00Z"), 7900, 10900);
    const d = due([r], now, { checkedAt: Date.parse("2026-12-27T12:00:00Z") })!;
    const hold = priceRiseHold(d, null, now);
    const e = priceRiseEmail(d, hold, { domain: "acme.com", resultsUrl: "https://r", checkoutUrl: "https://c" });
    expect(e.subject).toBe("The Pro Report price went up to $109 (yours is held for 48 hours)");
    expect(e.text).not.toContain("just went up");
    expect(e.text).toContain("The Pro Report went from $79 to $109 for new orders on Wednesday, December 30 at 9:12am UTC. Every 10 reports sold in real paid orders move a price up one step (a license counts as its number of reports, so one order can fill a step), and the $79 step had filled.");
    expect(e.text).toContain("(Your free check on acme.com showed $49.)");
    expect(e.text).toContain("I've held the prices from just before that rise for you: Pro Report $79 · Snapshot $9 until Friday, January 1 at 12:00pm UTC.");
    expect(e.text).toContain("This is the only price email you'll get from me.");
    expect(e.text).toContain("https://c");
  });
});
