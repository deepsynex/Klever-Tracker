/**
 * Golden cases from the reference workbook "Product Evaluation Template - New.xlsm" (cached values
 * read with openpyxl; no macros run) and from the reference screenshots. Each case names its source.
 *
 * - Metrics (Tyres Database N:T): the app must match the workbook, except that it returns null where
 *   the workbook shows #DIV/0! or a negative km (by design, metrics.ts).
 * - Conditions (Inspection Data M:O): where the app's rules differ from the workbook's, the case pins
 *   the app's current value and records the workbook's. The owner chose to keep the app's rules until
 *   the backend switches both sides together (backend-requests/tyres-workbook-parity.md, TW1).
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS, pressureCondition, treadCondition, tyreMetrics, wearCondition } from "./metrics";

/** One Tyres Database row: D fitment km, H original tread, I price, J current odometer, K/L/M treads. */
function metricsOf(r: { D: number; H: number; I: number; J: number; K: number; L: number; M: number }) {
  return tyreMetrics({
    outer: r.K,
    center: r.L,
    inner: r.M,
    actualPressure: null,
    recommendedPressure: null,
    originalTread: r.H,
    price: r.I,
    fitments: [{ fittedOdometerKm: r.D, removedOdometerKm: null, removedAt: null }],
    currentOdometerKm: r.J,
  });
}

describe("workbook parity: Tyres Database metrics (N average, O running km, P wear, Q km/mm, R life, S/T CPK)", () => {
  it.each([
    {
      src: "Tyres Database row 91",
      row: { D: 209204, H: 20, I: 1050, J: 209551, K: 19.8, L: 19.6, M: 19.4 },
      want: { N: 19.6, O: 347, P: 0.02, Q: 867.5, R: 15615, S: 3.0259366, T: 0.067243 },
    },
    {
      src: "Tyres Database row 2",
      row: { D: 5235.5, H: 14.5, I: 1050, J: 465464, K: 13, L: 13, M: 13 },
      want: { N: 13, O: 460228.5, P: 0.1034483, Q: 306819, R: 3835237.5, S: 0.0022815, T: 0.00027378 },
    },
    {
      src: "Tyres Database row 21 (CONMIX SHJ-1-92252 FL; screenshot 368)",
      row: { D: 454152, H: 14.5, I: 1000, J: 483048, K: 8.8, L: 9.1, M: 9.1 },
      want: { N: 9, O: 28896, P: 0.3793103, Q: 5253.818, R: 65672.727, S: 0.0346069, T: 0.015227 },
    },
    {
      src: "Tyres Database row 15",
      row: { D: 164520, H: 12.5, I: 510, J: 244019, K: 9.8, L: 9.9, M: 9.2 },
      want: { N: 9.6333333, O: 79499, P: 0.2293333, Q: 27732.209, R: 291188.198, S: 0.0064152, T: 0.0017514 },
    },
  ])("$src", ({ row, want }) => {
    const m = metricsOf(row);
    expect(m.avgTread).toBeCloseTo(want.N, 5);
    expect(m.runningKm).toBeCloseTo(want.O, 5);
    expect(m.wearPct).toBeCloseTo(want.P, 6);
    expect(m.wearRateKmPerMm).toBeCloseTo(want.Q, 2);
    expect(m.expectedLifeKm).toBeCloseTo(want.R, 2);
    expect(m.currentCpk).toBeCloseTo(want.S, 6);
    expect(m.expectedCpk).toBeCloseTo(want.T, 7);
  });

  it("Screenshot 368 (CONMIX D1LO): expected life 126000 km, expected CPK 0.0079 at 1000 AED", () => {
    const m = metricsOf({ D: 454152, H: 14.5, I: 1000, J: 483048, K: 11.9, L: 11.1, M: 11.9 });
    expect(m.expectedLifeKm).toBeCloseTo(126000, 6);
    expect(m.expectedCpk).toBeCloseTo(0.0079, 4);
    expect(m.wearPct).toBeCloseTo(0.2, 2);
  });

  it("Tyres Database row 3 (no wear yet): the workbook's #DIV/0! is null; current CPK still matches", () => {
    const m = metricsOf({ D: 5235.5, H: 14.5, I: 1050, J: 64554, K: 14.5, L: 14.5, M: 14.5 });
    expect(m.runningKm).toBeCloseTo(59318.5, 5);
    expect(m.wearPct).toBe(0);
    expect(m.wearRateKmPerMm).toBeNull();
    expect(m.expectedLifeKm).toBeNull();
    expect(m.expectedCpk).toBeNull();
    expect(m.currentCpk).toBeCloseTo(0.0177011, 6);
  });

  it("Tyres Database row 9 (odometer below fitment km): no negative km or CPK; the app shows none", () => {
    const m = metricsOf({ D: 4564564, H: 16, I: 1050, J: 86546, K: 16, L: 16, M: 16 });
    expect(m.runningKm).toBeNull();
    expect(m.currentCpk).toBeNull();
  });

  it("Expected life uses the workbook's 2 mm removal depth", () => {
    expect(DEFAULT_THRESHOLDS.removalMm).toBe(2);
  });
});

describe("workbook parity: Inspection Data conditions where the app and workbook agree", () => {
  it.each([
    {
      src: "row 59 (pressure difference exactly 5)",
      h: 130,
      i: 125,
      t: [17.2, 17.5, 17.9],
      m: "good",
      n: "good",
      o: "uniform",
    },
    { src: "row 248 (N248 / O248)", h: 120, i: 125, t: [19.8, 19.6, 19.4], m: "good", n: "good", o: "uniform" },
    { src: "row 75", h: 130, i: 125, t: [14.8, 14, 13], m: "good", n: "good", o: "inner" },
    { src: "row 211", h: 120, i: 125, t: [4.3, 5.9, 9.9], m: "critical", n: "good", o: "outer" },
    { src: "row 204 (wear)", h: null, i: null, t: [13.7, 15, 13.6], m: "good", n: null, o: "shoulder" },
    { src: "row 207", h: null, i: null, t: [9.5, 10.5, 11.9], m: "good", n: null, o: "outer" },
    { src: "row 18 (wear: |K−L| exactly 1)", h: null, i: null, t: [10.5, 10, 11], m: "good", n: null, o: "uniform" },
  ])("$src", ({ h, i, t, m, n, o }) => {
    expect(treadCondition(t)).toBe(m);
    expect(pressureCondition(h, i)).toBe(n);
    expect(wearCondition(t[0], t[1], t[2])).toBe(o);
  });

  it("row 76: a non-numeric pressure ('-') is the workbook's Not Available; the app has no condition", () => {
    expect(pressureCondition(null, 125)).toBeNull();
  });

  it("Tread below 3 mm needs replacement in both", () => {
    expect(treadCondition([2.9, 8, 8])).toBe("needs_replacement");
    expect(treadCondition([3, 8, 8])).toBe("critical");
  });
});

/**
 * Known differences (TW1). Each pins the app's value today; when the rules are switched to the
 * workbook's on both the API and the web, flip these to the workbook value.
 */
describe("workbook parity: known differences kept by decision (TW1)", () => {
  it.each([
    { src: "row 18: 135 vs 125 psi", workbook: "Higher Inflation", app: "good", h: 135, i: 125 },
    {
      src: "row 204: 118 vs 125 psi (screenshot 369 shows 118 as Lower)",
      workbook: "Lower Inflation",
      app: "good",
      h: 118,
      i: 125,
    },
    { src: "boundary: 119 vs 125 psi (6 psi below)", workbook: "Lower Inflation", app: "good", h: 119, i: 125 },
    { src: "row 6: 100 vs 125 psi", workbook: "Lower Inflation", app: "under_inflated", h: 100, i: 125 },
  ])("pressure $src: workbook $workbook, app $app", ({ h, i, app }) => {
    expect(pressureCondition(h, i)).toBe(app);
  });

  it("tread exactly 6.0 mm: workbook Critical (3–6 inclusive), app good (below 6)", () => {
    expect(treadCondition([6, 8, 8])).toBe("good");
  });

  it("row 6 wear 12/10/11: workbook Center Wear (centre ≥1 mm below both), app inner (needs >1 mm)", () => {
    expect(wearCondition(12, 10, 11)).toBe("inner");
  });

  it("blank grooves: workbook Uniform Wear (blanks count as 0), app no condition", () => {
    expect(wearCondition(null, null, null)).toBeNull();
  });
});
