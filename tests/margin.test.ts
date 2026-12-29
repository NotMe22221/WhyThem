import { describe, expect, it } from "vitest";
import { PRICES } from "@/lib/costs";
import {
  CODE_TERMS,
  COST_CAP_CENTS,
  CREDIT_TIERS,
  DRIFT_MIN_SAMPLES,
  PLANNING_BUDGET_MULTIPLE,
  COST_ESTIMATE_CENTS,
  DELIVERY_COST_CENTS,
  MAX_CODE_DISCOUNT,
  MIN_LIST_PER_REPORT_CENTS,
  MIN_REPORT_CENTS,
  PLANNING_COST_CENTS,
  TARGET_MARGIN,
  UNIT_USD,
  chargeAfterCode,
  costDrift,
  creditCostCents,
  creditsOf,
  estimateRun,
  feeCents,
  licenseMargin,
  margin,
  marginCents,
  marginSummary,
  minLicenseListCents,
  minPriceCents,
  moneyBack,
  orderMargin,
  worstChargeCents,
  type MarginOrder,
} from "@/lib/margin";
import { LADDER, START_SLOTS } from "@/lib/ladder";
import { PROMOS } from "@/lib/promos";
import { PRESETS } from "@/lib/pipeline/presets";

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
    for (const t of ["snapshot", "pro", "dfy"] as const) {
      const list = START_SLOTS[t].priceCents;
      for (const price of [list, ...PROMOS.map((p) => chargeAfterCode(list, p))]) {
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
  it("plans at 1.5× the preset budget per run, between the budget and the runner's hard stop", () => {
    expect(PLANNING_BUDGET_MULTIPLE).toBe(1.5);
    expect(PLANNING_COST_CENTS.snapshot).toBe(Math.round(PRESETS.snapshot.budgetUsd * 150));
    expect(PLANNING_COST_CENTS.pro).toBe(2 * Math.round(PRESETS.pro.budgetUsd * 150));
    expect(PLANNING_COST_CENTS.snapshot).toBeLessThan(COST_CAP_CENTS.snapshot);
    expect(PLANNING_COST_CENTS.pro / 2).toBeLessThan(COST_CAP_CENTS.pro);
  });

  it("is whole dollars and keeps ≥ 30% at the planning cost", () => {
    for (const t of ["snapshot", "pro"] as const) {
      const min = MIN_REPORT_CENTS[t];
      expect(min % 100).toBe(0);
      expect(margin(min, PLANNING_COST_CENTS[t]).pct).toBeGreaterThanOrEqual(TARGET_MARGIN);
      // ...and it's the lowest whole-dollar price that does.
      expect(margin(min - 100, PLANNING_COST_CENTS[t]).pct).toBeLessThan(TARGET_MARGIN);
    }
    expect(MIN_REPORT_CENTS).toEqual({ snapshot: 700, pro: 2900 });
  });

  it("stays at or below the starting list prices", () => {
    expect(MIN_REPORT_CENTS.snapshot).toBeLessThanOrEqual(LADDER.start.snapshot);
    expect(MIN_REPORT_CENTS.pro).toBeLessThanOrEqual(LADDER.start.pro);
  });

  it("minPriceCents rounds up to whole dollars", () => {
    expect(minPriceCents(0)).toBe(100);
    expect(minPriceCents(250)).toBe(500);
  });
});

describe("promotion codes against license floors", () => {
  it("CODE_TERMS mirrors every code in PROMOS (terms only, no code names)", () => {
    const terms = PROMOS.map((p) => ({
      ...(p.percentOff ? { percentOff: p.percentOff } : {}),
      ...(p.amountOffCents ? { amountOffCents: p.amountOffCents } : {}),
      ...(p.minimumCents ? { minimumCents: p.minimumCents } : {}),
    }));
    expect([...CODE_TERMS]).toEqual(terms);
    expect(JSON.stringify(CODE_TERMS)).not.toMatch(/[A-Z]{4,}/);
    expect(MAX_CODE_DISCOUNT).toBe(Math.max(...PROMOS.map((p) => p.percentOff ?? 0)) / 100);
  });

  it("chargeAfterCode applies percent (rounded against us) and fixed codes with their minimum", () => {
    expect(chargeAfterCode(4900)).toBe(4900);
    expect(chargeAfterCode(4900, { percentOff: 30 })).toBe(3430);
    expect(chargeAfterCode(999, { percentOff: 25 })).toBe(749); // 249.75 off → 250
    expect(chargeAfterCode(3900, { amountOffCents: 2000, minimumCents: 4000 })).toBe(3900);
    expect(chargeAfterCode(4000, { amountOffCents: 2000, minimumCents: 4000 })).toBe(2000);
    expect(worstChargeCents(4000)).toBe(2000); // $20 off beats 30% here
    expect(worstChargeCents(10000)).toBe(7000);
  });

  it("the review's case: 5 Snapshots at the old list floor ($40) fall under the floor with SOURCECODE20", () => {
    const l = licenseMargin({ priceCents: 4000, snapshot: 5, pro: 0 });
    expect(l.aboveFloor).toBe(true);
    expect(l.worstChargeCents).toBe(2000);
    expect(l.aboveFloorWithAnyCode).toBe(false);
    expect(l.minListCents).toBe(5500); // floor $35 + $20
    const withCode = licenseMargin({ priceCents: 4000, snapshot: 5, pro: 0 }, { code: { amountOffCents: 2000, minimumCents: 4000 } });
    expect(withCode.chargedCents).toBe(2000);
    expect(withCode.aboveFloor).toBe(false);
  });

  // Every code in PROMOS, on a range of example licenses priced at their minimum list price and above.
  const BUNDLES = [
    [1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [10, 0], [25, 0], [100, 0],
    [0, 1], [0, 2], [0, 3], [0, 5], [0, 10], [0, 20], [0, 50],
    [5, 1], [10, 5], [1, 1],
  ] as const;

  it("minLicenseListCents survives every PROMOS code at that price and every price above it", () => {
    for (const [snapshot, pro] of BUNDLES) {
      const min = minLicenseListCents(snapshot, pro);
      const floor = snapshot * MIN_REPORT_CENTS.snapshot + pro * MIN_REPORT_CENTS.pro;
      expect(min % 100).toBe(0);
      for (let list = min; list <= min + 20000; list += 100) {
        for (const p of PROMOS) {
          const charged = chargeAfterCode(list, p);
          expect(charged, `${snapshot}S+${pro}P at ${list} with ${p.code}`).toBeGreaterThanOrEqual(floor);
          expect(licenseMargin({ priceCents: list, snapshot, pro }, { code: p }).planning.pct).toBeGreaterThanOrEqual(TARGET_MARGIN - 1e-9);
        }
        expect(licenseMargin({ priceCents: list, snapshot, pro }).aboveFloorWithAnyCode).toBe(true);
      }
      // ...and one dollar less is not safe with some code (it's the lowest such price), unless that's under the floor itself.
      expect(licenseMargin({ priceCents: min - 100, snapshot, pro }).aboveFloorWithAnyCode).toBe(false);
    }
  });

  it("MIN_LIST_PER_REPORT_CENTS is safe for bundles of any size, $20 off included", () => {
    for (let n = 1; n <= 100; n++) {
      for (const p of PROMOS) {
        expect(chargeAfterCode(n * MIN_LIST_PER_REPORT_CENTS.snapshot, p), `${n} Snapshots, ${p.code}`).toBeGreaterThanOrEqual(n * MIN_REPORT_CENTS.snapshot);
        expect(chargeAfterCode(n * MIN_LIST_PER_REPORT_CENTS.pro, p), `${n} Pro, ${p.code}`).toBeGreaterThanOrEqual(n * MIN_REPORT_CENTS.pro);
      }
    }
    // Deeper than percent alone: the fixed $20 code sets it on small bundles.
    expect(MIN_LIST_PER_REPORT_CENTS.snapshot).toBeGreaterThan(Math.ceil(MIN_REPORT_CENTS.snapshot / (1 - MAX_CODE_DISCOUNT) / 100) * 100);
  });

  it("licenseMargin checks every credit against its floor", () => {
    expect(licenseMargin({ priceCents: 3500, snapshot: 5, pro: 0 }).aboveFloor).toBe(true);
    expect(licenseMargin({ priceCents: 3400, snapshot: 5, pro: 0 }).aboveFloor).toBe(false);
    const l = licenseMargin({ priceCents: 19900, snapshot: 0, pro: 5 });
    expect(l.aboveFloor).toBe(true);
    expect(l.perReportCents).toBe(3980);
    expect(l.planning.pct).toBeGreaterThanOrEqual(TARGET_MARGIN);
    expect(licenseMargin({ priceCents: 14400, snapshot: 0, pro: 5 }).aboveFloor).toBe(false);
  });
});

describe("costDrift (admin banner)", () => {
  it("gives no verdict with too few runs", () => {
    const d = costDrift(Array.from({ length: DRIFT_MIN_SAMPLES - 1 }, () => ({ kind: "pro", cents: 2000 })));
    expect(d.find((x) => x.kind === "pro")).toMatchObject({ alarm: false, overPlanning: false, n: DRIFT_MIN_SAMPLES - 1 });
  });

  it("alarms when the median run costs over 30% more than the estimate, and flags runs over the planning cost", () => {
    const at = (kind: string, cents: number, n = 5) => Array.from({ length: n }, () => ({ kind, cents }));
    const ok = costDrift([...at("snapshot", COST_ESTIMATE_CENTS.snapshot), ...at("pro", Math.round(COST_ESTIMATE_CENTS.pro * 1.29))]);
    expect(ok.every((d) => !d.alarm && !d.overPlanning)).toBe(true);
    const bad = costDrift([...at("snapshot", Math.round(COST_ESTIMATE_CENTS.snapshot * 1.4)), ...at("pro", PLANNING_COST_CENTS.pro / 2 + 1)]);
    expect(bad.find((d) => d.kind === "snapshot")).toMatchObject({ alarm: true, overPlanning: false });
    expect(bad.find((d) => d.kind === "pro")).toMatchObject({ alarm: true, overPlanning: true });
    // Demo / free runs (0 cost) and other kinds are ignored.
    expect(costDrift([...at("teaser", 9999), ...at("pro", 0)]).every((d) => d.n === 0)).toBe(true);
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

  it("estimates a license from its credits: never shows it as pure profit", () => {
    const r = orderMargin(o({ tier: "lic_pro5", amountCents: 9900, recordedCostCents: 0 }));
    expect(r.costEstimated).toBe(true);
    expect(r.costCents).toBe(creditCostCents(CREDIT_TIERS.lic_pro5));
    expect(r.estimatedCostCents).toBe(r.costCents);
    expect(r.pct).toBeLessThan(0.94);
    // $99 for 5 Pro credits is under the floor (5 × $29): flagged even though the expected margin looks fine.
    expect(r.flag).toBe("below_floor");
    expect(orderMargin(o({ tier: "lic_pro5", amountCents: 19600, recordedCostCents: 0 })).flag).toBeNull();
    // Credits from the order's metadata work for any tier.
    const m = orderMargin(o({ tier: "bundle_x", amountCents: 9900, recordedCostCents: 0, credits: { credits_pro: "20" } }));
    expect(m.costCents).toBe(creditCostCents({ snapshot: 0, pro: 20 }));
    expect(m.flag).toBe("below_cost");
    expect(creditsOf("lic_snap10")).toEqual({ snapshot: 10, pro: 0 });
    expect(creditsOf("pro")).toBeNull();
  });

  it("flags a paid tier with no cost model and nothing in the ledger instead of showing it green", () => {
    const r = orderMargin(o({ tier: "something_new", amountCents: 9900, recordedCostCents: 0 }));
    expect(r.flag).toBe("unknown_cost");
    expect(orderMargin(o({ tier: "something_new", amountCents: 9900, recordedCostCents: 500 })).flag).toBeNull();
    expect(marginSummary([o({ id: "n", tier: "something_new", recordedCostCents: 0 })], new Date(0)).unknownCost.map((x) => x.id)).toEqual(["n"]);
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
    expect(s.estimatedCostCents).toBe(0);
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
