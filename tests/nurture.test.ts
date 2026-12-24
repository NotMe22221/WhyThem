import { describe, expect, it } from "vitest";
import {
  clearGains,
  day21Email,
  dueLeadSteps,
  dueRerunStep,
  emailKey,
  leadEmail,
  needsHandFollowUp,
  pickBuyerStep,
  postRerunEmail,
  recoveryEmail,
  rerunEmail,
  rerunOfferEmail,
  type BuyerFacts,
} from "@/lib/nurture";
import { rerunReadyEmail, rerunWindowLine, reportLinksEmail } from "@/lib/email";
import { slotLine, slotPrices } from "@/lib/ladder";
import { TIERS } from "@/lib/pipeline/presets";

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

describe("buyer lifecycle: day 21, paid re-run offers, after a re-run", () => {
  const now = Date.parse("2027-01-13T15:00:00Z"); // a Wednesday: no digest in the way
  const none = new Map<string, number>();
  const base = (over: Partial<BuyerFacts> = {}): BuyerFacts => ({
    id: "s1",
    kind: "snapshot",
    source: null,
    agency: false,
    completedAt: now - 21 * D,
    entitled: false,
    rerunChild: false,
    upgraded: false,
    superseded: false,
    chainRoot: "s1",
    plan: { open: 3, due: 1 },
    ...over,
  });
  const early = new Map([
    ["upgrade:s1", now - 18 * D],
    ["feedback:s1", now - 17 * D],
  ]);

  it("day 21: a paid Snapshot gets 'see what changed' once, from day 21 to 28", () => {
    expect(pickBuyerStep(base({ completedAt: now - 20 * D }), early, now)).toBeNull();
    expect(pickBuyerStep(base(), early, now)).toEqual({ kind: "day21", key: "day21:s1" });
    expect(pickBuyerStep(base({ completedAt: now - 27 * D }), early, now)?.kind).toBe("day21");
    expect(pickBuyerStep(base({ completedAt: now - 28 * D }), early, now)).toBeNull();
    expect(pickBuyerStep(base(), new Map([...early, ["day21:s1", now - 3 * D]]), now)).toBeNull();
  });
  it("day 21: never for upgraded Snapshots, children, agency reports or Pro", () => {
    expect(pickBuyerStep(base({ upgraded: true }), early, now)).toBeNull();
    expect(pickBuyerStep(base({ source: "rerun" }), early, now)).toBeNull();
    expect(pickBuyerStep(base({ source: "upgrade" }), early, now)).toBeNull();
    expect(pickBuyerStep(base({ agency: true }), early, now)).toBeNull();
    expect(pickBuyerStep(base({ kind: "pro" }), early, now)).toBeNull();
  });
  it("day 21: waits 2 days after another email about the same report", () => {
    expect(pickBuyerStep(base(), new Map([...early, ["rerun_open:s1", now - D]]), now)).toBeNull();
    expect(pickBuyerStep(base(), new Map([...early, ["rerun_open:s1", now - 2 * D]]), now)?.kind).toBe("day21");
  });
  it("one person with two Snapshots in the day-21 window gets the second a day later, not in the next hourly run", () => {
    const b = base({ id: "s2", chainRoot: "s2" });
    const sent = new Map([...early, ["upgrade:s2", now - 18 * D], ["feedback:s2", now - 17 * D]]);
    expect(pickBuyerStep(base(), sent, now)?.key).toBe("day21:s1");
    sent.set("day21:s1", now);
    expect(pickBuyerStep(b, sent, now + 3600e3)).toBeNull();
    expect(pickBuyerStep(b, sent, now + D - 3600e3)).toBeNull();
    expect(pickBuyerStep(b, sent, now + D)?.key).toBe("day21:s2");
    // The gap counts every logged email to the person, e.g. a free-check tips email an hour ago.
    expect(pickBuyerStep(base(), new Map([...early, ["tips1", now - 3600e3]]), now)).toBeNull();
  });

  const pro = (over: Partial<BuyerFacts> = {}) => base({ id: "p1", chainRoot: "p1", kind: "pro", entitled: true, completedAt: now - 61 * D, ...over });
  const proSent = new Map([
    ["feedback:p1", now - 55 * D],
    ["rerun_open:p1", now - 54 * D],
    ["rerun_mid:p1", now - 31 * D],
    ["rerun_last:p1", now - 8 * D],
  ]);
  it("offer (a): once at day 61–68 when the included re-run closed unused", () => {
    expect(pickBuyerStep(pro({ completedAt: now - 60 * D }), proSent, now)).toBeNull();
    expect(pickBuyerStep(pro(), proSent, now)).toEqual({ kind: "offer_expired", key: "offer_expired:p1" });
    expect(pickBuyerStep(pro({ completedAt: now - 67 * D }), proSent, now)?.kind).toBe("offer_expired");
    expect(pickBuyerStep(pro({ completedAt: now - 68 * D }), proSent, now)).toBeNull();
    expect(pickBuyerStep(pro(), new Map([...proSent, ["offer_expired:p1", now - 3 * D]]), now)).toBeNull();
  });
  it("offer (a): not when the re-run was used, the report has no re-run, or it's an agency report", () => {
    expect(pickBuyerStep(pro({ rerunChild: true }), proSent, now)).toBeNull();
    expect(pickBuyerStep(pro({ entitled: false }), proSent, now)).toBeNull();
    expect(pickBuyerStep(pro({ agency: true }), proSent, now)).toBeNull();
  });

  const child = (over: Partial<BuyerFacts> = {}) => base({ id: "c1", chainRoot: "p0", kind: "pro", source: "rerun", completedAt: now - 30 * D, ...over });
  const childSent = new Map([["postrerun:p0", now - 27 * D]]);
  it("offer (b): once 30–37 days after a re-run completed, only on the newest run", () => {
    expect(pickBuyerStep(child({ completedAt: now - 29 * D }), childSent, now)).toBeNull();
    expect(pickBuyerStep(child(), childSent, now)).toEqual({ kind: "offer_again", key: "offer_again:c1" });
    expect(pickBuyerStep(child({ completedAt: now - 36 * D }), childSent, now)?.kind).toBe("offer_again");
    expect(pickBuyerStep(child({ completedAt: now - 37 * D }), childSent, now)).toBeNull();
    expect(pickBuyerStep(child({ rerunChild: true }), childSent, now)).toBeNull(); // already checked again
    expect(pickBuyerStep(child(), new Map([...childSent, ["offer_again:c1", now - 3 * D]]), now)).toBeNull();
    expect(pickBuyerStep(child({ agency: true }), childSent, now)).toBeNull();
  });
  it("never two re-run offers to one person in the same week", () => {
    const other = new Map([...childSent, ["offer_expired:p9", now - 3 * D]]);
    expect(pickBuyerStep(child(), other, now)).toBeNull();
    expect(pickBuyerStep(child(), new Map([...childSent, ["offer_expired:p9", now - 7 * D]]), now)?.kind).toBe("offer_again");
    expect(pickBuyerStep(pro(), new Map([...proSent, ["offer_again:c9", now - D]]), now)).toBeNull();
  });

  it("after a re-run: once per chain, 2–5 days after the re-run completed", () => {
    const c = (days: number, over: Partial<BuyerFacts> = {}) => child({ completedAt: now - days * D, ...over });
    expect(pickBuyerStep(c(1.9), none, now)).toBeNull();
    expect(pickBuyerStep(c(2), none, now)).toEqual({ kind: "postrerun", key: "postrerun:p0" });
    expect(pickBuyerStep(c(4.9), none, now)?.kind).toBe("postrerun");
    expect(pickBuyerStep(c(5), none, now)).toBeNull();
    // A second paid re-run in the same chain doesn't ask again.
    expect(pickBuyerStep(c(3, { id: "c2" }), new Map([["postrerun:p0", now - 40 * D]]), now)).toBeNull();
    expect(pickBuyerStep(c(3, { agency: true }), none, now)).toBeNull();
  });
  it("re-run children skip the generic feedback step (they get the post-re-run ask instead)", () => {
    for (let d = 3; d < 14; d++) {
      const step = pickBuyerStep(child({ completedAt: now - d * D }), new Map([["postrerun:p0", now - 30 * D]]), now);
      expect(step?.kind).not.toBe("feedback");
    }
    expect(pickBuyerStep(child({ completedAt: now - 3 * D }), none, now)?.kind).toBe("postrerun");
    // An original report still gets it.
    expect(pickBuyerStep(base({ kind: "pro", completedAt: now - 3 * D }), none, now)?.kind).toBe("feedback");
  });
});

describe("buyer lifecycle emails", () => {
  it("day 21 quotes the real upgrade price, slots and plan progress", () => {
    const slots = slotPrices({ snapshot: 0, pro: 3, dfy: 0 });
    const m = day21Email({
      brand: "Acme",
      questions: 30,
      creditCents: 900,
      toPayCents: slots.pro.priceCents - 900,
      proCents: slots.pro.priceCents,
      slotLine: slotLine(slots.pro),
      done: 2,
      total: 8,
      upgradeUrl: "https://x/checkout?tier=pro&upgrade=s1",
      planUrl: "https://x/p/s1?t=a",
    });
    expect(m.subject).toBe("Acme, 3 weeks on: see what changed");
    expect(m.text).toContain("Pro asks your Snapshot's 30 questions again plus 20 more, and shows what changed since your Snapshot on the questions both asked");
    expect(m.text).toContain("Your $9 counts toward it, so the upgrade is $40. Today's Pro price is $49 (7 left at $49, then $79).");
    expect(m.text).toContain("Your plan shows 2 of 8 tasks done.");
    expect(m.text).toContain("https://x/checkout?tier=pro&upgrade=s1");
    expect(m.text).not.toMatch(/included re-run/);
    const withRerun = day21Email({ ...{ brand: "Acme", questions: 30, creditCents: 0, toPayCents: 4900, proCents: 4900, slotLine: null, done: 0, total: 8, upgradeUrl: "u", planUrl: "p" }, rerun: { until: new Date("2027-01-30T12:00:00Z"), url: "https://x/r/s1?t=a#rerun" } });
    expect(withRerun.text).toContain("Pro is $49 today.");
    expect(withRerun.text).toContain("Your included re-run is open until January 30: https://x/r/s1?t=a#rerun");
  });
  it("re-run offers link the paid re-run checkout and print the $39 price from the tier", () => {
    const a = rerunOfferEmail("offer_expired", { brand: "Acme", date: new Date("2027-01-30T12:00:00Z"), priceCents: TIERS.rerun.priceCents, questions: 50, checkoutUrl: "https://x/checkout?tier=rerun&rerunOf=p1&rt=tok", done: 3, total: 9 });
    expect(a.subject).toBe("Acme: your included re-run closed on January 30. You can still run one: $39");
    expect(a.text).toContain("Your included re-run for Acme closed on January 30 without being used. You can still run one: $39");
    expect(a.text).toContain("https://x/checkout?tier=rerun&rerunOf=p1&rt=tok");
    const b = rerunOfferEmail("offer_again", { brand: "Acme", date: new Date("2027-02-10T12:00:00Z"), priceCents: TIERS.rerun.priceCents, questions: 50, checkoutUrl: "https://x/checkout?tier=rerun&rerunOf=c1&rt=ctok", done: 5, total: 9, last: "it showed clear gains on Perplexity" });
    expect(b.subject).toBe("Acme: check again? $39, compared with your February 10 re-run");
    expect(b.text).toContain("(it showed clear gains on Perplexity)");
    expect(b.text).toContain("rerunOf=c1&rt=ctok");
    for (const m of [a, b]) expect(m.subject + m.text).not.toMatch(/hurry|last chance|act now|only \d+ left/i);
  });
  it("after a re-run: asks what changed when there are clear gains, otherwise whether it helped; quotes only with OK", () => {
    const g = postRerunEmail({ brand: "Acme", headline: "clear gains on Perplexity", verdict: "Overall: a clear gain (10% → 20% of answers mention you).", gains: true, reportUrl: "https://x/r/c1?t=c", referUrl: "https://x/refer?r=c1&t=c" });
    expect(g.subject).toBe("Acme: clear gains on Perplexity. What did you change?");
    expect(g.text).toContain("Looks like clear gains on Perplexity for Acme. Would you tell us in a sentence what you changed?");
    expect(g.text).toContain("We only quote you with your OK");
    expect(g.text).toContain("https://x/refer?r=c1&t=c");
    const n = postRerunEmail({ brand: "Acme", headline: "no clear change yet", verdict: "Overall: no clear change yet.", gains: false, reportUrl: "u", referUrl: null });
    expect(n.subject).toBe("Acme: no clear change yet. Did the report still help?");
    expect(n.text).toContain("No clear change yet is common at this stage");
    expect(n.text).toContain("We only quote you with your OK");
    expect(n.text).not.toContain("/refer");
  });
  it("only counts clear gains when nothing dropped clearly overall", () => {
    const ch = (points: number, clear: boolean) => ({ before: { k: 0, n: 1 }, now: { k: 0, n: 1 }, points, clear });
    expect(clearGains({ overall: ch(8, true), perEngine: {} })).toBe(true);
    expect(clearGains({ overall: ch(2, false), perEngine: { a: ch(15, true) } })).toBe(true);
    expect(clearGains({ overall: ch(-9, true), perEngine: { a: ch(15, true) } })).toBe(false);
    expect(clearGains({ overall: ch(3, false), perEngine: { a: ch(4, false) } })).toBe(false);
  });
  it("sends mixed results (gains on one engine, drops on another, no clear overall change) the neutral ask", () => {
    const ch = (points: number, clear: boolean) => ({ before: { k: 0, n: 1 }, now: { k: 0, n: 1 }, points, clear });
    const mixed = { overall: ch(1, false), perEngine: { perplexity: ch(15, true), chatgpt: ch(-12, true) } };
    expect(clearGains(mixed)).toBe(false);
    const headline = "no clear change overall; gains on Perplexity, drops on ChatGPT";
    const m = postRerunEmail({ brand: "Acme", headline, verdict: "v", gains: clearGains(mixed), reportUrl: "https://x/r/2?t=b", referUrl: null });
    expect(m.subject).toBe(`Acme: ${headline}. Did the report still help?`);
    expect(m.text).not.toMatch(/Looks like|what you changed/);
    // A clear overall gain still counts, even with a drop on one engine (the headline says so).
    expect(clearGains({ overall: ch(9, true), perEngine: { perplexity: ch(15, true), chatgpt: ch(-12, true) } })).toBe(true);
  });
});

describe("report links email: re-run chains", () => {
  it("lists each re-run right after the report it follows, marked as such", () => {
    const m = reportLinksEmail([
      { kind: "pro", domain: "acme.com", brand: "Acme", date: new Date("2026-11-01T12:00:00Z"), url: "https://x/r/1?t=a" },
      { kind: "pro", domain: "acme.com", brand: "Acme", date: new Date("2026-12-15T12:00:00Z"), url: "https://x/r/2?t=b", isRerun: true, follows: { date: new Date("2026-11-01T12:00:00Z"), how: "rerun" } },
    ]);
    expect(m.text).toContain("  ↳ Acme (acme.com) · Pro Report re-run · December 15 (re-run of your November 1 report)\n      Report: https://x/r/2?t=b");
    expect(m.text.indexOf("r/1?t=a")).toBeLessThan(m.text.indexOf("r/2?t=b"));
  });
});
