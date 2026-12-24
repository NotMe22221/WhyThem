import { describe, expect, it } from "vitest";
import {
  chargedFromSession,
  commissionTargetCents,
  creditDelta,
  disputeFeeCents,
  disputeTakesMoney,
  honouredPriceCents,
  isRevenueStatus,
  packCredits,
  quotedProductCents,
  revokeTarget,
  statusAfterRefund,
  statusWithoutDispute,
  toRevenueCents,
} from "@/lib/money";
import { orderDispute, orderFee, profitSummary } from "@/lib/export";
import { isSelfReferral } from "@/lib/referrals";

describe("friend-discounted orders", () => {
  it("record the charged total, with the list price (before the friend discount) kept apart", () => {
    // Pro $49 with the friend's 20%: the session asked for $39.20.
    expect(chargedFromSession({ amount_total: 3920, total_details: { amount_discount: 0 } }, 4900, 3920)).toEqual({ amountCents: 3920, discountCents: 0, taxCents: 0, listCents: 4900 });
    // No total from Stripe: fall back to what the session asked for, never the undiscounted list price.
    expect(chargedFromSession({ amount_total: null }, 4900, 3920).amountCents).toBe(3920);
  });
  it("quotedProductCents: the price quoted for the product, so 'prices have gone up' is never said of a discount", () => {
    // Pro at $49, friend discount $9.80: quoted $49, the same as today's price (no "gone up" note).
    expect(quotedProductCents({ amountCents: 3920, metadata: { friendDiscountCents: 980 } }, 3900)).toBe(4900);
    // Snapshot $9 with the friend discount and the $39 re-run add-on.
    expect(quotedProductCents({ amountCents: 720 + 3900, addons: ["rerun"], metadata: { friendDiscountCents: 180 } }, 3900)).toBe(900);
    // Snapshot -> Pro upgrade: $49 with a $9 credit.
    expect(quotedProductCents({ amountCents: 4000, metadata: { creditCents: 900 } }, 3900)).toBe(4900);
    // A plain order: its amount.
    expect(quotedProductCents({ amountCents: 4900, metadata: null }, 3900)).toBe(4900);
  });
});

describe("what a paid order records", () => {
  it("records what Stripe charged after a promotion code, not the list price", () => {
    // $49 Pro with LOST404 (20% off): Stripe charges $39.20.
    expect(chargedFromSession({ amount_total: 3920, total_details: { amount_discount: 980, amount_tax: 0 } }, 4900)).toEqual({ amountCents: 3920, discountCents: 980, taxCents: 0, listCents: 4900 });
  });
  it("records $0 for a 100%-off code", () => {
    expect(chargedFromSession({ amount_total: 0, total_details: { amount_discount: 900 } }, 900).amountCents).toBe(0);
  });
  it("leaves tax out of revenue", () => {
    expect(chargedFromSession({ amount_total: 5929, total_details: { amount_tax: 1029 } }, 4900).amountCents).toBe(4900);
  });
  it("falls back to the list amount only when Stripe sent no total", () => {
    expect(chargedFromSession({}, 4900).amountCents).toBe(4900);
  });
});

describe("refunds", () => {
  it("converts charge-level refunds (with tax) to revenue terms", () => {
    expect(toRevenueCents(5929, 5929, 4900)).toBe(4900); // full refund = the whole order
    expect(toRevenueCents(2965, 5929, 4900)).toBe(2450); // half
    expect(toRevenueCents(0, 5929, 4900)).toBe(0);
    expect(toRevenueCents(1000, 1000, 1000)).toBe(1000);
  });
  it("derives the status from the cumulative refunded amount and keeps a dispute", () => {
    expect(statusAfterRefund("paid", 1000, 4900)).toBe("partially_refunded");
    expect(statusAfterRefund("partially_refunded", 4900, 4900)).toBe("refunded");
    expect(statusAfterRefund("disputed", 4900, 4900)).toBe("disputed");
    expect(statusWithoutDispute(0, 4900)).toBe("paid");
    expect(statusWithoutDispute(100, 4900)).toBe("partially_refunded");
  });
  it("only counts statuses where money was taken", () => {
    for (const s of ["paid", "partially_refunded", "refunded", "disputed"]) expect(isRevenueStatus(s)).toBe(true);
    for (const s of ["pending", "processing", "superseded", "payment_failed", "dev_unpaid"]) expect(isRevenueStatus(s)).toBe(false);
  });
});

describe("agency credits on refunds and disputes", () => {
  const pack = packCredits("agency10");
  it("matches what fulfillAgency grants", () => {
    expect(pack).toEqual({ snapshot: 10, pro: 0, teaser: 20 });
    expect(packCredits("agency25")).toEqual({ snapshot: 25, pro: 5, teaser: 50 });
  });
  it("takes back credits in proportion to the refund, rounded up", () => {
    expect(revokeTarget(packCredits("agency3"), 12900, 4300, false)).toEqual({ snapshot: 1, pro: 0, teaser: 2 });
    expect(revokeTarget(pack, 39900, 39900, false)).toEqual(pack);
    expect(revokeTarget(pack, 39900, 0, false)).toEqual({ snapshot: 0, pro: 0, teaser: 0 });
  });
  it("freezes the whole pack while a dispute holds the money", () => {
    expect(revokeTarget(pack, 39900, 0, true)).toEqual(pack);
  });
  it("applies only the difference, so repeated events never take twice", () => {
    const first = revokeTarget(pack, 39900, 3990, false);
    expect(creditDelta(first, undefined)).toEqual({ snapshot: 1, pro: 0, teaser: 2 });
    expect(creditDelta(first, first)).toEqual({ snapshot: 0, pro: 0, teaser: 0 });
    // A later, larger refund (or the same events out of order) converges on the bigger total.
    expect(creditDelta(revokeTarget(pack, 39900, 19950, false), first)).toEqual({ snapshot: 4, pro: 0, teaser: 8 });
  });
});

describe("referral commissions", () => {
  it("shrinks with partial refunds, is zero during a dispute and on full refunds", () => {
    expect(commissionTargetCents(4900, 0, false, 0.3)).toBe(1470);
    expect(commissionTargetCents(4900, 2450, false, 0.3)).toBe(735);
    expect(commissionTargetCents(4900, 4900, false, 0.3)).toBe(0);
    expect(commissionTargetCents(4900, 0, true, 0.3)).toBe(0);
  });
  it("never pays an agency for its own purchases", () => {
    const agency = { id: "a1", email: "me@agency.io", customerId: "c1", domain: "agency.io" };
    expect(isSelfReferral(agency, { agencyId: "a1" }, "x@y.com")).toBe(true);
    expect(isSelfReferral(agency, { topUpAgencyId: "a1" }, "x@y.com")).toBe(true);
    expect(isSelfReferral(agency, { agencyDomain: "agency.io" }, "colleague@gmail.com")).toBe(true);
    expect(isSelfReferral(agency, {}, "colleague@agency.io")).toBe(true);
    expect(isSelfReferral(agency, {}, "ME@agency.io")).toBe(true);
    expect(isSelfReferral(agency, { customerId: "c1" }, "x@y.com")).toBe(true);
    expect(isSelfReferral(agency, { agencyDomain: "client.com" }, "owner@client.com")).toBe(false);
  });
});

describe("disputes", () => {
  it("knows which dispute states hold our money", () => {
    expect(disputeTakesMoney("needs_response")).toBe(true);
    expect(disputeTakesMoney("lost")).toBe(true);
    expect(disputeTakesMoney("won")).toBe(false);
    expect(disputeTakesMoney("warning_needs_response")).toBe(false);
  });
  it("sums Stripe's dispute fees from the balance transactions", () => {
    expect(disputeFeeCents([{ fee: 1500 }])).toBe(1500);
    expect(disputeFeeCents([{ fee: 1500 }, { fee: 1500 }, { fee: -1500 }])).toBe(1500);
    expect(disputeFeeCents(undefined)).toBe(0);
  });
});

describe("profit with disputes and missing fees", () => {
  const order = (o: Partial<Parameters<typeof orderFee>[0]>) => ({ status: "paid", livemode: true, amountCents: 4900, refundedCents: 0, stripeFeeCents: 172, metadata: {}, ...o });
  it("flags a missing Stripe fee as an estimate instead of $0", () => {
    expect(orderFee(order({ stripeFeeCents: null }))).toEqual({ cents: 172, estimated: true });
    expect(orderFee(order({ stripeFeeCents: null, amountCents: 0 }))).toEqual({ cents: 0, estimated: false });
    expect(orderFee(order({ stripeFeeCents: null, status: "pending" }))).toEqual({ cents: 0, estimated: false });
  });
  it("subtracts the disputed money and the dispute fee, and gives the money back when we win", () => {
    const lost = order({ status: "disputed", metadata: { dispute: { id: "dp", status: "lost", amountCents: 4900, feeCents: 1500 } } });
    expect(orderDispute(lost)).toEqual({ heldCents: 4900, feeCents: 1500 });
    const won = order({ status: "paid", metadata: { dispute: { id: "dp", status: "won", amountCents: 4900, feeCents: 1500 } } });
    expect(orderDispute(won)).toEqual({ heldCents: 0, feeCents: 1500 });
    // Partly refunded, then disputed: never subtract more than the buyer still had paid.
    const both = order({ status: "disputed", refundedCents: 2000, metadata: { dispute: { id: "dp", status: "needs_response", amountCents: 4900, feeCents: 1500 } } });
    expect(orderDispute(both).heldCents).toBe(2900);
  });
  it("puts it together, ignoring unpaid, superseded and processing orders", () => {
    const s = profitSummary(
      [
        order({}),
        order({ status: "disputed", stripeFeeCents: 172, metadata: { dispute: { id: "dp", status: "lost", amountCents: 4900, feeCents: 1500 } } }),
        order({ status: "paid", stripeFeeCents: null, amountCents: 3920 }),
        order({ status: "superseded", stripeFeeCents: null }),
        order({ status: "processing", stripeFeeCents: null }),
        order({ status: "payment_failed", stripeFeeCents: null }),
      ],
      [],
    );
    expect(s.gross).toBe(4900 + 4900 + 3920);
    expect(s.disputed).toBe(4900);
    expect(s.disputeFees).toBe(1500);
    expect(s.feesEstimated).toBe(1);
    expect(s.fees).toBe(172 + 172 + Math.round(3920 * 0.029 + 30));
    expect(s.profit).toBe(s.gross - s.disputed - s.disputeFees - s.fees);
  });
});

// shownCents here is already verified (lib/price-token); tests/price-token.test.ts covers unsigned and forged prices.
describe("slot price shown at checkout", () => {
  it("charges the live price when nothing was shown or nothing moved", () => {
    expect(honouredPriceCents(undefined, 4900, 7900)).toBe(7900);
    expect(honouredPriceCents(900, 4900, 4900)).toBe(4900); // tampered lower price: ignored
  });
  it("honours the price the page showed if the slot price moved up meanwhile", () => {
    expect(honouredPriceCents(4900, 4900, 7900)).toBe(4900);
  });
  it("never goes below the recent price or above the live price", () => {
    expect(honouredPriceCents(100, 4900, 7900)).toBe(4900);
    expect(honouredPriceCents(99900, 4900, 7900)).toBe(7900);
    // Prices can fall (refunds free a slot): then the live price is the floor too.
    expect(honouredPriceCents(4900, 7900, 4900)).toBe(4900);
  });
});
