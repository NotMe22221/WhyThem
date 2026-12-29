import { describe, expect, it } from "vitest";
import { PRICES } from "@/lib/costs";
import {
  COST_CAP_CENTS,
  COST_ESTIMATE_CENTS,
  DELIVERY_COST_CENTS,
  MAX_CODE_DISCOUNT,
  MIN_LIST_PER_REPORT_CENTS,
  MIN_REPORT_CENTS,
  PLANNING_COST_CENTS,
  TARGET_MARGIN,
  UNIT_USD,
  estimateRun,
  feeCents,
  licenseMargin,
  margin,
  marginCents,
  marginSummary,
  minPriceCents,
  moneyBack,
  orderMargin,
  type MarginOrder,
} from "@/lib/margin";
import { LADDER, START_SLOTS } from "@/lib/ladder";
import { PROMOS } from "@/lib/promos";

describe("unit prices", () => {
  it("mirror lib/costs.ts (the prices the adapters record in the ledger)", () => {
    expect(UNIT_USD.contextdevPerCredit).toBe(PRICES.contextdevPerCredit);
    expect(UNIT_USD.dataforseoLlmLive).toBe(PRICES.dataforseoLlmLive);
    expect(UNIT_USD.dataforseoAio).toBeCloseTo(PRICES.dataforseoSerpLive * 2);
    expect(UNIT_USD.perplexity).toEqual(PRICES.perplexity);
    expect(UNIT_USD.anthropicHaiku).toEqual(PRICES.anthropicHaiku);
    expect(UNIT_USD.openaiMini).toEqual(PRICES.openaiMini);
    expect(UNIT_USD.openaiNano).toEqual(PRICES.openaiNano);
    expect(UNIT_USD.geminiFlash.grounding).toBe(PRICES.geminiFlash.grounding);
    expect(UNIT_USD.serpapiPerSearch).toBe(PRICES.serpapiPerSearch);
  });
});

describe("cost estimates", () => {
  it("itemise every run and stay under each preset's budget", () => {
    for (const k of ["teaser", "snapshot", "pro"] as const) {
      const e = estimateRun(k);
      expect(e.lines.length).toBeGreaterThan(3);
      expect(e.usd).toBeGreaterThan(0);
      expect(COST_ESTIMATE_CENTS[k]).toBeLessThanOrEqual(COST_CAP_CENTS[k] / 2); // the preset budget
    }
    expect(COST_ESTIMATE_CENTS.teaser).toBeLessThan(COST_ESTIMATE_CENTS.snapshot);
    expect(COST_ESTIMATE_CENTS.snapshot).toBeLessThan(COST_ESTIMATE_CENTS.pro);
    expect(COST_ESTIMATE_CENTS.rerun).toBe(COST_ESTIMATE_CENTS.pro);
  });

  it("counts the Pro Report's included re-run in what a Pro sale commits us to", () => {
    expect(DELIVERY_COST_CENTS.pro).toBe(2 * COST_ESTIMATE_CENTS.pro);
    expect(DELIVERY_COST_CENTS.snapshot).toBe(COST_ESTIMATE_CENTS.snapshot);
    expect(DELIVERY_COST_CENTS.agency25).toBeGreaterThan(DELIVERY_COST_CENTS.agency10);
  });
});

describe("fees", () => {
  it("card 2.9% + 30¢ plus Managed Payments, nothing on a $0 order", () => {
    expect(feeCents(0)).toBe(0);
    expect(feeCents(4900, { managedPayments: false })).toBe(Math.round(4900 * PRICES.stripe.pct + PRICES.stripe.fixedCents));
    expect(feeCents(4900)).toBe(Math.round(4900 * 0.064 + 30));
    expect(feeCents(4900)).toBeGreaterThan(feeCents(4900, { managedPayments: false }));
  });
});

describe("margins", () => {
  it("are positive and ≥ 30% for every starting list price, with any single code", () => {
    const deepest = Math.max(...PROMOS.map((p) => p.percentOff ?? 0)) / 100;
    expect(deepest).toBeLessThanOrEqual(MAX_CODE_DISCOUNT);
    for (const t of ["snapshot", "pro", "dfy"] as const) {
      const list = START_SLOTS[t].priceCents;
      for (const price of [list, Math.round(list * (1 - deepest))]) {
        const m = margin(price, DELIVERY_COST_CENTS[t]);
        expect(m.pct, `${t} at ${price}`).toBeGreaterThanOrEqual(TARGET_MARGIN);
      }
    }
  });

  it("marginCents = price − fee − delivery cost", () => {
    expect(marginCents(900, "snapshot")).toBe(900 - feeCents(900) - COST_ESTIMATE_CENTS.snapshot);
    expect(marginCents(0, "rerun")).toBe(-COST_ESTIMATE_CENTS.pro);
  });

  it("a $0 reward re-run is a pure cost", () => {
    const m = margin(0, DELIVERY_COST_CENTS.rerun);
    expect(m.profitCents).toBeLessThan(0);
    expect(m.pct).toBe(-1);
  });
});

describe("MIN_REPORT_CENTS (license contract)", () => {
  it("is whole dollars and keeps ≥ 30% at the planning cost", () => {
    for (const t of ["snapshot", "pro"] as const) {
      const min = MIN_REPORT_CENTS[t];
      expect(min % 100).toBe(0);
      expect(margin(min, PLANNING_COST_CENTS[t]).pct).toBeGreaterThanOrEqual(TARGET_MARGIN);
      // ...and it's the lowest whole-dollar price that does.
      expect(margin(min - 100, PLANNING_COST_CENTS[t]).pct).toBeLessThan(TARGET_MARGIN);
    }
    expect(MIN_REPORT_CENTS).toEqual({ snapshot: 500, pro: 2000 });
  });

  it("is below the starting list prices, and the list floor survives the deepest code", () => {
    expect(MIN_REPORT_CENTS.snapshot).toBeLessThanOrEqual(LADDER.start.snapshot);
    expect(MIN_REPORT_CENTS.pro).toBeLessThanOrEqual(LADDER.start.pro);
    for (const t of ["snapshot", "pro"] as const) expect(Math.floor(MIN_LIST_PER_REPORT_CENTS[t] * (1 - MAX_CODE_DISCOUNT))).toBeGreaterThanOrEqual(MIN_REPORT_CENTS[t]);
  });

  it("minPriceCents rounds up to whole dollars", () => {
    expect(minPriceCents(0)).toBe(100);
    expect(minPriceCents(250)).toBe(500);
  });

  it("licenseMargin checks every credit against its floor", () => {
    expect(licenseMargin({ priceCents: 2500, snapshot: 5, pro: 0 }).aboveFloor).toBe(true);
    expect(licenseMargin({ priceCents: 2400, snapshot: 5, pro: 0 }).aboveFloor).toBe(false);
    const l = licenseMargin({ priceCents: 14900, snapshot: 0, pro: 5 });
    expect(l.aboveFloor).toBe(true);
    expect(l.perReportCents).toBe(2980);
    expect(l.planning.pct).toBeGreaterThanOrEqual(TARGET_MARGIN);
    expect(licenseMargin({ priceCents: 9900, snapshot: 0, pro: 5 }).aboveFloor).toBe(false);
  });
});

const o = (x: Partial<MarginOrder>): MarginOrder => ({
  id: "o1",
  tier: "pro",
  status: "paid",
  livemode: true,
  amountCents: 4900,
  refundedCents: 0,
  stripeFeeCents: null,
  recordedCostCents: 400,
  marketingCents: 0,
  at: new Date("2026-12-29T12:00:00Z"),
  ...x,
});

describe("orderMargin / marginSummary (admin panel)", () => {
  it("uses the real Stripe fee when recorded, else an estimate", () => {
    expect(orderMargin(o({ stripeFeeCents: 172 })).feeCents).toBe(172);
    const est = orderMargin(o({}));
    expect(est.feeEstimated).toBe(true);
    expect(est.feeCents).toBe(feeCents(4900));
    expect(est.profitCents).toBe(4900 - feeCents(4900) - 400);
    expect(est.flag).toBeNull();
  });

  it("flags orders sold below cost and thin ones", () => {
    expect(orderMargin(o({ amountCents: 900, recordedCostCents: 900 })).flag).toBe("below_cost");
    expect(orderMargin(o({ amountCents: 900, recordedCostCents: 600 })).flag).toBe("thin");
    // A refunded order keeps its cost: below cost.
    expect(orderMargin(o({ status: "refunded", refundedCents: 4900 })).flag).toBe("below_cost");
    // A $0 order (100% code / friend reward) that ran a report.
    expect(orderMargin(o({ amountCents: 0, recordedCostCents: 200 })).flag).toBe("below_cost");
    // An open dispute holds the money.
    expect(orderMargin(o({ status: "disputed" })).revenueCents).toBe(0);
  });

  it("estimates an agency pack's cost from its credits when the ledger has nothing for it", () => {
    const r = orderMargin(o({ tier: "agency10", amountCents: 39900, recordedCostCents: 0 }));
    expect(r.costEstimated).toBe(true);
    expect(r.costCents).toBe(DELIVERY_COST_CENTS.agency10);
  });

  it("counts referral commission", () => {
    expect(orderMargin(o({ marketingCents: 1470 })).profitCents).toBe(4900 - feeCents(4900) - 400 - 1470);
  });

  it("summarises only live orders where money was taken, inside the window", () => {
    const since = new Date("2026-12-01T00:00:00Z");
    const s = marginSummary(
      [
        o({ id: "a" }),
        o({ id: "test", livemode: false }),
        o({ id: "pending", status: "pending" }),
        o({ id: "old", at: new Date("2026-11-01T00:00:00Z") }),
        o({ id: "cheap", amountCents: 500, recordedCostCents: 600 }),
      ],
      since,
    );
    expect(s.rows.map((r) => r.id)).toEqual(["a", "cheap"]);
    expect(s.belowCost.map((r) => r.id)).toEqual(["cheap"]);
    expect(s.revenueCents).toBe(5400);
    expect(s.profitCents).toBe(s.rows.reduce((t, r) => t + r.profitCents, 0));
  });
});

describe("moneyBack", () => {
  it("shows how much AI spend is still to earn back, then recouped", () => {
    expect(moneyBack({ aiSpentCents: 10000, profitCents: -4000 })).toMatchObject({ recouped: false, toGoCents: 4000, keptCents: 6000, share: 0.6 });
    expect(moneyBack({ aiSpentCents: 10000, profitCents: 2500, fixedCents: 1000 })).toMatchObject({ recouped: true, toGoCents: 0, share: 1, afterFixedCents: 1500 });
    expect(moneyBack({ aiSpentCents: 0, profitCents: 0 }).share).toBe(1);
  });
});
