import { describe, expect, it } from "vitest";
import { dueLeadSteps, emailKey, leadEmail, needsHandFollowUp } from "@/lib/nurture";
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
