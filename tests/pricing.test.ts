import { describe, expect, it } from "vitest";
import { LADDER, START_SLOTS, dollars, slotLine, slotPrices } from "@/lib/ladder";

const sold = (snapshot: number, pro: number, dfy: number) => slotPrices({ snapshot, pro, dfy });

describe("slot pricing", () => {
  it("starts low", () => {
    expect(START_SLOTS.snapshot.priceCents).toBe(1900);
    expect(START_SLOTS.pro.priceCents).toBe(4900);
    expect(START_SLOTS.dfy.priceCents).toBe(19900);
    expect(START_SLOTS.pro.left).toBe(10);
  });
  it("rises $30 after every 10 real sales", () => {
    expect(sold(0, 9, 0).pro.priceCents).toBe(4900);
    expect(sold(0, 9, 0).pro.left).toBe(1);
    expect(sold(0, 10, 0).pro.priceCents).toBe(7900);
    expect(sold(0, 10, 0).pro.left).toBe(10);
    expect(sold(0, 25, 0).pro.priceCents).toBe(10900);
    expect(slotLine(sold(0, 25, 0).pro)).toBe("5 left at $109, then $139");
  });
  it("never goes above $500", () => {
    expect(sold(0, 10_000, 0).pro.priceCents).toBe(LADDER.MAX_CENTS);
    expect(sold(0, 10_000, 0).pro.left).toBeNull();
    expect(slotLine(sold(0, 10_000, 0).pro)).toBeNull();
    expect(sold(0, 10_000, 10_000).dfy.priceCents).toBe(LADDER.MAX_CENTS);
  });
  it("keeps the Snapshot at least $30 below Pro, and done-for-you at least $100 above Pro", () => {
    const a = sold(40, 0, 0); // Snapshot would be $139, Pro is still $49
    expect(a.snapshot.priceCents).toBe(1900);
    expect(a.snapshot.left).toBeNull(); // held price: no slot claim
    const b = sold(0, 60, 0); // Pro $229, done-for-you's own ladder still $199
    expect(b.dfy.priceCents).toBe(b.pro.priceCents + 10000);
    expect(b.dfy.left).toBeNull();
  });
  it("never promises a Snapshot rise that the Pro guard would block", () => {
    expect(START_SLOTS.snapshot.priceCents).toBe(1900);
    expect(slotLine(START_SLOTS.snapshot)).toBeNull(); // Pro is $49, so Snapshot can't reach $49 yet
    const s = sold(0, 10, 0); // Pro $79: Snapshot may now rise to $49
    expect(slotLine(s.snapshot)).toBe("10 left at $19, then $49");
  });
  it("formats dollars", () => {
    expect(dollars(9900)).toBe("$99");
    expect(dollars(4990)).toBe("$49.90");
  });
});
