import { describe, expect, it } from "vitest";
import { dueLeadSteps, dueRerunStep, emailKey, leadEmail, needsHandFollowUp, recoveryEmail, rerunEmail } from "@/lib/nurture";
import { rerunReadyEmail, rerunWindowLine, reportLinksEmail } from "@/lib/email";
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

describe("re-run reminders", () => {
  const none = new Set<string>();
  it("opens on day 7, nudges on day 30 and warns on day 53, once each", () => {
    expect(dueRerunStep(6 * D, none, false, 7)).toBeNull();
    expect(dueRerunStep(7 * D, none, false, 7)).toBe("rerun_open");
    expect(dueRerunStep(8 * D, new Set(["rerun_open"]), false, 7)).toBeNull();
    expect(dueRerunStep(30 * D, new Set(["rerun_open"]), false, 7)).toBe("rerun_mid");
    expect(dueRerunStep(31 * D, new Set(["rerun_open", "rerun_mid"]), false, 7)).toBeNull();
    expect(dueRerunStep(53 * D, new Set(["rerun_open", "rerun_mid"]), false, 7)).toBe("rerun_last");
    expect(dueRerunStep(54 * D, new Set(["rerun_open", "rerun_mid", "rerun_last"]), false, 7)).toBeNull();
  });
  it("stops once the re-run is used or the window has closed", () => {
    expect(dueRerunStep(7 * D, none, true, 7)).toBeNull();
    expect(dueRerunStep(53 * D, none, true, 7)).toBeNull();
    expect(dueRerunStep(60 * D, none, false, 7)).toBeNull();
  });
  it("never sends a late 'open' email next to the day-30 one (each step has its own window)", () => {
    expect(dueRerunStep(25 * D, none, false, 7)).toBeNull();
    expect(dueRerunStep(45 * D, new Set(["rerun_open"]), false, 7)).toBeNull();
  });

  const x = { brand: "Acme", kind: "pro", done: 3, total: 9, reportUrl: "https://x/r/1?t=a", planUrl: "https://x/p/1?t=a", until: new Date("2027-01-30T12:00:00Z"), now: Date.parse("2027-01-23T12:00:00Z") };
  it("report real plan progress and the real closing date, with no invented urgency", () => {
    const open = rerunEmail("rerun_open", x);
    expect(open.subject).toBe("Your free re-run for Acme is open");
    expect(open.text).toContain("best run after you've shipped at least one fix. Your plan shows 3 of 9 tasks done.");
    expect(open.text).toContain("https://x/r/1?t=a#rerun");
    expect(open.text).toContain("https://x/p/1?t=a");
    const last = rerunEmail("rerun_last", x);
    expect(last.subject).toBe("Your re-run for Acme closes on January 30");
    expect(last.text).toContain("(7 days left)");
    for (const m of [open, rerunEmail("rerun_mid", x), last]) expect(m.subject + m.text).not.toMatch(/hurry|last chance|act now/i);
    expect(rerunEmail("rerun_open", { ...x, kind: "snapshot" }).subject).toBe("Your included re-run for Acme is open");
  });
  it("the report-ready email says when the re-run opens and closes", () => {
    const line = rerunWindowLine("pro", { from: new Date("2026-12-08T10:00:00Z"), until: new Date("2027-01-30T10:00:00Z") });
    expect(line).toBe("Your free re-run opens December 8 and closes January 30; we'll remind you.");
  });
});

describe("re-run finished email", () => {
  const q = (text: string, k: number) => ({ text, perEngine: { perplexity_api: { mentioned: k, total: 3, noResult: 0 } } });
  it("leads with the tested verdict, not a bare score change", () => {
    const before = { prompts: Array.from({ length: 10 }, (_, i) => q(`Q${i}`, 0)) };
    const now = { prompts: Array.from({ length: 10 }, (_, i) => q(`Q${i}`, 2)) };
    const m = rerunReadyEmail({ name: "Acme", url: "https://x/r/2?t=b", before, now });
    expect(m.subject).toBe("Your re-run for Acme: clear gains on Perplexity");
    expect(m.text).toContain("Compared on the 10 questions and 1 engine both runs answered.");
    expect(m.subject + m.text).not.toMatch(/Score \d+ → \d+/);
  });
  it("says 'no clear change yet' when moves are within noise", () => {
    const before = { prompts: Array.from({ length: 10 }, (_, i) => q(`Q${i}`, i < 3 ? 1 : 0)) };
    const now = { prompts: Array.from({ length: 10 }, (_, i) => q(`Q${i}`, i < 4 ? 1 : 0)) };
    expect(rerunReadyEmail({ name: "Acme", url: "u", before, now }).subject).toBe("Your re-run for Acme: no clear change yet");
  });
});

describe("report links email", () => {
  it("lists paid reports with plan and re-run status, then free checks", () => {
    const m = reportLinksEmail([
      { kind: "pro", domain: "acme.com", brand: "Acme", date: new Date("2026-12-01T12:00:00Z"), url: "https://x/r/1?t=a", planUrl: "https://x/p/1?t=a", rerun: "opens December 8" },
      { kind: "teaser", domain: "acme.com", brand: "Acme", date: new Date("2026-11-20T12:00:00Z"), url: "https://x/t/2?t=b" },
    ]);
    expect(m.text).toContain("Acme (acme.com) · Pro Report · December 1");
    expect(m.text).toContain("Action plan: https://x/p/1?t=a");
    expect(m.text).toContain("Re-run: opens December 8");
    expect(m.text.indexOf("Your reports:")).toBeLessThan(m.text.indexOf("Your recent free checks:"));
  });
});
