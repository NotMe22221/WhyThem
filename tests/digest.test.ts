import { describe, expect, it } from "vitest";
import { DIGEST_MAX, digestEmail, digestHour, isoWeek, pickBuyerStep, type BuyerFacts } from "@/lib/nurture";
import { weekTasks } from "@/lib/plan";

const D = 864e5;
// Monday December 28 2026, 15:00 UTC (ISO week 2026-W53).
const monday = Date.parse("2026-12-28T15:00:00Z");
const facts = (over: Partial<BuyerFacts> = {}): BuyerFacts => ({
  id: "r1",
  kind: "pro",
  source: null,
  agency: false,
  completedAt: monday - 20 * D,
  entitled: true,
  rerunChild: true, // re-run already used, so no re-run reminders get in the way
  upgraded: false,
  superseded: false,
  chainRoot: "r1",
  plan: { open: 5, due: 2 },
  ...over,
});
const none = new Map<string, number>();

describe("ISO weeks and the Monday window", () => {
  it("numbers weeks the ISO way, across year ends", () => {
    expect(isoWeek(Date.parse("2026-12-24T12:00:00Z"))).toBe("2026-W52");
    expect(isoWeek(Date.parse("2026-12-28T12:00:00Z"))).toBe("2026-W53");
    expect(isoWeek(Date.parse("2027-01-03T23:00:00Z"))).toBe("2026-W53"); // Sunday: same week as the Monday before
    expect(isoWeek(Date.parse("2027-01-04T00:00:00Z"))).toBe("2027-W01");
    expect(isoWeek(Date.parse("2025-12-29T10:00:00Z"))).toBe("2026-W01");
  });
  it("sends Mondays 13:00–20:00 UTC only", () => {
    expect(digestHour(Date.parse("2026-12-28T12:59:00Z"))).toBe(false);
    expect(digestHour(Date.parse("2026-12-28T13:00:00Z"))).toBe(true);
    expect(digestHour(Date.parse("2026-12-28T19:59:00Z"))).toBe(true);
    expect(digestHour(Date.parse("2026-12-28T20:00:00Z"))).toBe(false);
    expect(digestHour(Date.parse("2026-12-29T15:00:00Z"))).toBe(false); // Tuesday
    expect(digestHour(Date.parse("2026-12-27T15:00:00Z"))).toBe(false); // Sunday
  });
});

describe("weekly digest: who gets it", () => {
  it("goes out on a Monday for a paid report with tasks due, once per ISO week", () => {
    expect(pickBuyerStep(facts(), none, monday)).toEqual({ kind: "digest", key: "digest:r1:2026-W53" });
    expect(pickBuyerStep(facts(), new Map([["digest:r1:2026-W53", monday - 3600e3]]), monday + 3600e3)).toBeNull();
    // Next Monday is a new week.
    expect(pickBuyerStep(facts(), new Map([["digest:r1:2026-W53", monday]]), monday + 7 * D)?.key).toBe("digest:r1:2027-W01");
  });
  it("never goes out on other days", () => {
    for (let d = 1; d < 7; d++) expect(pickBuyerStep(facts(), none, monday + d * D)).toBeNull();
  });
  it("only from day 7 to day 90 after delivery", () => {
    const fb = new Map([["feedback:r1", monday - 30 * D]]); // the day 3–14 feedback ask already went
    expect(pickBuyerStep(facts({ completedAt: monday - 6 * D }), fb, monday)).toBeNull();
    expect(pickBuyerStep(facts({ completedAt: monday - 7 * D }), fb, monday)?.kind).toBe("digest");
    expect(pickBuyerStep(facts({ completedAt: monday - 89 * D }), none, monday)?.kind).toBe("digest");
    expect(pickBuyerStep(facts({ completedAt: monday - 90 * D }), none, monday)).toBeNull();
  });
  it("needs at least one open task that's overdue or due within 7 days, and stops when every task is done", () => {
    expect(pickBuyerStep(facts({ plan: { open: 4, due: 0 } }), none, monday)).toBeNull();
    expect(pickBuyerStep(facts({ plan: { open: 0, due: 0 } }), none, monday)).toBeNull();
  });
  it(`stops after ${DIGEST_MAX} per report`, () => {
    const sent = new Map(Array.from({ length: DIGEST_MAX }, (_, i) => [`digest:r1:2026-W${40 + i}`, monday - (10 - i) * 7 * D] as [string, number]));
    expect(pickBuyerStep(facts(), sent, monday)).toBeNull();
    sent.delete("digest:r1:2026-W40");
    expect(pickBuyerStep(facts(), sent, monday)?.kind).toBe("digest");
    // Another report's digests don't count toward this one's cap.
    const other = new Map(Array.from({ length: DIGEST_MAX }, (_, i) => [`digest:r2:2026-W${40 + i}`, monday - (13 - i) * 7 * D] as [string, number]));
    expect(pickBuyerStep(facts(), other, monday)?.kind).toBe("digest");
  });
  it("skips a week that already had a re-run reminder (or any other email about this report)", () => {
    const sunday = monday - D;
    const thisWeekEarlier = new Map([["rerun_mid:r1", Date.parse("2026-12-28T09:00:00Z")]]);
    expect(pickBuyerStep(facts(), thisWeekEarlier, monday)).toBeNull();
    // A reminder in last ISO week but within 2 days still holds it back (the 2-day gap).
    expect(pickBuyerStep(facts(), new Map([["rerun_mid:r1", sunday]]), monday)).toBeNull();
    // A week-old reminder doesn't.
    expect(pickBuyerStep(facts(), new Map([["rerun_mid:r1", monday - 7 * D]]), monday)?.kind).toBe("digest");
    // An email about another report holds it back for a day (the per-person gap), but not for the week.
    expect(pickBuyerStep(facts(), new Map([["rerun_mid:r2", monday - 3600e3]]), monday)).toBeNull();
    expect(pickBuyerStep(facts(), new Map([["rerun_mid:r2", monday - 25 * 3600e3]]), monday)?.kind).toBe("digest");
  });
  it("one digest per person per week, even with several reports", () => {
    expect(pickBuyerStep(facts(), new Map([["digest:r2:2026-W53", monday - 3600e3]]), monday)).toBeNull();
    expect(pickBuyerStep(facts(), new Map([["digest:r2:2026-W52", monday - 7 * D]]), monday)?.kind).toBe("digest");
  });
  it("never goes to agency or white-label reports, or to a report a newer run in its chain replaced", () => {
    expect(pickBuyerStep(facts({ agency: true }), none, monday)).toBeNull();
    expect(pickBuyerStep(facts({ superseded: true }), none, monday)).toBeNull();
  });
  it("gives way to a due re-run reminder (one email per report per run)", () => {
    const f = facts({ rerunChild: false, completedAt: monday - 30 * D });
    expect(pickBuyerStep(f, new Map([["rerun_open:r1", monday - 20 * D]]), monday)?.kind).toBe("rerun_mid");
  });
});

describe("weekly digest: the email", () => {
  const now = Date.parse("2026-12-28T15:00:00Z");
  const tasks = [
    { id: "fix:a", title: "Unblock OAI-SearchBot", due: new Date("2026-12-20T09:00:00Z") },
    { id: "fix:b", title: "Answer buyer questions", due: new Date("2026-12-30T09:00:00Z") },
    { id: "post:0", title: "LinkedIn: post", due: new Date("2027-01-02T09:00:00Z") },
    { id: "fix:c", title: "Comparison page", due: new Date("2026-12-31T09:00:00Z") },
    { id: "fix:d", title: "Later", due: new Date("2027-02-01T09:00:00Z") },
  ];
  const week = weekTasks(tasks, {}, now);
  const m = digestEmail({
    brand: "Acme",
    items: week.slice(0, 3).map((t) => ({ ...t, url: `https://x/p/1?t=tok#task-${t.id.replace(/:/g, "-")}` })),
    due: week.length,
    overdue: week.filter((t) => t.overdue).length,
    done: 2,
    total: 9,
    planUrl: "https://x/p/1?t=tok",
  });
  it("counts the tasks due this week and the overdue ones in the subject", () => {
    expect(m.subject).toBe("Acme: 4 plan tasks this week (1 overdue)");
    const one = digestEmail({ brand: "Acme", items: [], due: 1, overdue: 0, done: 0, total: 3, planUrl: "u" });
    expect(one.subject).toBe("Acme: 1 plan task this week");
  });
  it("lists up to 3 tasks, overdue first, each with a deep link to its row", () => {
    expect(m.text).toContain("1. Unblock OAI-SearchBot\n   Overdue: was due December 20\n   https://x/p/1?t=tok#task-fix-a");
    expect(m.text).toContain("2. Answer buyer questions\n   Due December 30\n   https://x/p/1?t=tok#task-fix-b");
    expect(m.text).toContain("#task-fix-c");
    expect(m.text).not.toContain("#task-post-0");
    expect(m.text).toContain("1 more due this week in your plan.");
  });
  it("shows real progress and says how often it comes, with no invented urgency", () => {
    expect(m.text).toContain("2 of 9 done.");
    expect(m.text).toContain(`at most ${DIGEST_MAX} times per report`);
    expect(m.subject + m.text).not.toMatch(/hurry|last chance|act now|\$/i);
  });
});
