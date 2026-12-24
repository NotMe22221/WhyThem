import { describe, expect, it } from "vitest";
import { dueLeadSteps, emailKey, leadEmail, needsHandFollowUp, recoveryEmail } from "@/lib/nurture";
import { slotPrices } from "@/lib/ladder";

const D = 864e5;
const created = Date.parse("2026-12-26T12:00:00Z");
const none = new Set<string>();

describe("follow-up timing", () => {
  it("sends nothing in the first day", () => {
    expect(dueLeadSteps(created, created + D - 1, none)).toEqual([]);
  });
  it("sends tips1 after a day, then tips2 after 3 days (never both at once)", () => {
    expect(dueLeadSteps(created, created + D, none)).toEqual(["tips1"]);
    expect(dueLeadSteps(created, created + 3 * D, none)).toEqual(["tips1"]); // backlog: one at a time
    expect(dueLeadSteps(created, created + 3 * D, new Set(["tips1"]))).toEqual(["tips2"]);
    expect(dueLeadSteps(created, created + 4 * D, new Set(["tips1", "tips2"]))).toEqual([]);
  });
  it("stops the tips for old leads, and never sends date-based deadline reminders", () => {
    expect(dueLeadSteps(created, created + 8 * D, none)).toEqual([]);
    expect(dueLeadSteps(created, Date.parse("2027-01-15T18:00:00Z"), new Set(["tips1", "tips2"]))).toEqual([]);
  });
  it("keys people by email, case-insensitively, without storing the address", () => {
    expect(emailKey("Jo@Example.com ")).toBe(emailKey("jo@example.com"));
    expect(emailKey("jo@example.com")).not.toContain("example");
  });
  it("quotes the live slot price and how many slots are really left", () => {
    const slots = slotPrices({ snapshot: 0, pro: 13, dfy: 0 }); // 13 Pro sales: second batch at $79, 7 left
    const e = leadEmail("tips1", { id: "r", domain: "us.com", accessToken: "t", metrics: { site: { brandName: "Us" } } }, Date.now(), slots);
    expect(e.text).toContain("$79 one-time");
    expect(e.text).toContain("7 left at $79, then $109");
  });
  it("hand follow-ups only reach leads the automatic tips never reached, once", () => {
    // still inside the automatic window: the cron will send tips1, so no hand email
    expect(needsHandFollowUp(created, created + 2 * D, none)).toBe(false);
    expect(needsHandFollowUp(created, created + 6 * D, none)).toBe(false);
    // past day 7 with no tips (e.g. ran the check before POSTAL_ADDRESS was set): hand follow-up
    expect(needsHandFollowUp(created, created + 7 * D, none)).toBe(true);
    // already had an automatic tip, or already followed up by hand: no
    expect(needsHandFollowUp(created, created + 8 * D, new Set(["tips1"]))).toBe(false);
    expect(needsHandFollowUp(created, created + 8 * D, new Set(["tips2"]))).toBe(false);
    expect(needsHandFollowUp(created, created + 8 * D, new Set(["hand"]))).toBe(false);
    // too old to be relevant
    expect(needsHandFollowUp(created, created + 30 * D, none)).toBe(false);
  });
});

describe("checkout recovery emails", () => {
  const base = { what: "report for us.com", url: "https://pay.example/r/1", tier: "pro", amountCents: 4900, addons: [] as string[] };
  const exp = Date.parse("2027-01-23T12:00:00Z");

  it("never invents a deadline: the reminder says until when the link really works", () => {
    const e = recoveryEmail(2, { ...base, expiresAt: exp }, slotPrices({ snapshot: 0, pro: 0, dfy: 0 }));
    expect(e.subject).toBe("Your saved WhyThem checkout is still here");
    expect(e.subject + e.text).not.toMatch(/expires soon|hurry|last chance/i);
    expect(e.text).toContain("The link works until January 23.");
  });

  it("only mentions price when new orders really cost more than the saved checkout", () => {
    const same = recoveryEmail(1, base, slotPrices({ snapshot: 0, pro: 3, dfy: 0 }));
    expect(same.text).not.toMatch(/Prices have gone up/);
    const up = recoveryEmail(2, base, slotPrices({ snapshot: 0, pro: 10, dfy: 0 }));
    expect(up.text).toContain("Prices have gone up since you started ($79 for new orders), but your saved checkout keeps the $49 price you were quoted.");
  });

  it("only promises the no-questions refund on orders it covers (not agency packs or done-for-you)", () => {
    const flat = slotPrices({ snapshot: 0, pro: 0, dfy: 0 });
    for (const step of [1, 2] as const) {
      expect(recoveryEmail(step, base, flat).text).toContain("no questions asked");
      const agency = recoveryEmail(step, { ...base, what: "agency pack", tier: "agency10", amountCents: 39900 }, flat).text;
      expect(agency).not.toMatch(/no questions asked/);
      expect(agency).toContain("Unused credits are refundable within 14 days of purchase.");
      const dfy = recoveryEmail(step, { ...base, what: "done-for-you order", tier: "dfy", amountCents: 19900 }, flat).text;
      expect(dfy).not.toMatch(/no questions asked/);
      expect(dfy).toContain("full refund if we don't deliver everything within 7 days");
    }
  });

  it("ignores the re-run add-on and non-ladder orders when comparing prices", () => {
    const snap = recoveryEmail(1, { ...base, tier: "snapshot", amountCents: 900 + 3900, addons: ["rerun"] }, slotPrices({ snapshot: 0, pro: 0, dfy: 0 }));
    expect(snap.text).not.toMatch(/Prices have gone up/);
    const agency = recoveryEmail(1, { ...base, tier: "agency10", amountCents: 100 }, slotPrices({ snapshot: 50, pro: 50, dfy: 50 }));
    expect(agency.text).not.toMatch(/Prices have gone up/);
  });
});
