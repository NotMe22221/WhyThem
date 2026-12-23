import { describe, expect, it } from "vitest";
import { DEADLINE_1, DEADLINE_2, dueLeadSteps, emailKey, leadEmail } from "@/lib/nurture";
import { LAUNCH } from "@/lib/pricing";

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
  it("stops the tips for old leads", () => {
    expect(dueLeadSteps(created, created + 8 * D, none)).toEqual([]);
  });
  it("sends the deadline reminders on Jan 13 and Jan 15 only while the launch price is live", () => {
    const sent = new Set(["tips1", "tips2"]);
    expect(dueLeadSteps(created, DEADLINE_1 + 60e3, sent)).toEqual(["deadline1"]);
    expect(dueLeadSteps(created, DEADLINE_2 + 60e3, new Set([...sent, "deadline1"]))).toEqual(["deadline2"]);
    // Jan 15 replaces Jan 13 if the 13th was missed.
    expect(dueLeadSteps(created, DEADLINE_2 + 60e3, sent)).toEqual(["deadline2"]);
    expect(dueLeadSteps(created, LAUNCH.endsAt + 1, sent)).toEqual([]);
  });
  it("doesn't send deadline reminders to people who arrived after them", () => {
    expect(dueLeadSteps(DEADLINE_2 + 1000, DEADLINE_2 + 2000, none)).toEqual([]);
  });
  it("keys people by email, case-insensitively, without storing the address", () => {
    expect(emailKey("Jo@Example.com ")).toBe(emailKey("jo@example.com"));
    expect(emailKey("jo@example.com")).not.toContain("example");
  });
  it("writes honest deadline copy with the real dates and prices", () => {
    const e = leadEmail("deadline2", { id: "r", domain: "us.com", accessToken: "t", metrics: { site: { brandName: "Us" } } }, DEADLINE_2 + 1);
    expect(e.subject).toContain("$99");
    expect(e.text).toContain("January 15, 2027");
    expect(e.text).toContain("$149");
  });
});
