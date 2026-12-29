import { describe, expect, it } from "vitest";
import type { TyreInspectionItem } from "@/lib/graphql/tyre-inspections";
import { inspectionHistory } from "./report-history";

const item = (id: string, positionCode: string, extra: Partial<TyreInspectionItem> = {}) =>
  ({
    id,
    positionCode,
    treadCondition: "good",
    pressureCondition: "under_inflated",
    wearCondition: "uniform",
    tyreCondition: "running",
    remarks: null,
    tyre: null,
    ...extra,
  }) as TyreInspectionItem;

describe("inspectionHistory (workbook Dashboard Inspection History, SORT newest first)", () => {
  it("lists every reading, newest inspection first, in the vehicle's position order", () => {
    const rows = inspectionHistory(
      [
        { id: "1", inspectedAt: "2025-01-25 06:00:00", items: [item("a", "D2RO")] },
        {
          id: "2",
          inspectedAt: "2025-07-31 06:00:00",
          items: [
            item("c", "D1LO", { remarks: "Minor inner wear observed." }),
            item("b", "FR", { tyre: { id: "t1", serialNo: "1255146142" } }),
          ],
        },
      ],
      ["FR", "FL", "D1LO", "D2RO"],
    );
    expect(rows.map((r) => `${r.inspectedAt.slice(0, 10)} ${r.positionCode}`)).toEqual([
      "2025-07-31 FR",
      "2025-07-31 D1LO",
      "2025-01-25 D2RO",
    ]);
    expect(rows[0]).toMatchObject({
      serialNo: "1255146142",
      tread: "good",
      pressure: "under_inflated",
      wear: "uniform",
    });
    expect(rows[1].remarks).toBe("Minor inner wear observed.");
  });
  it("is empty without inspections", () => {
    expect(inspectionHistory([])).toEqual([]);
  });
});
