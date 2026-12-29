/**
 * The tyre report's Inspection History (the workbook's Dashboard A158:G175): every reading of the
 * vehicle, newest inspection first and, within one, in the vehicle's position order. Pure, so it's
 * unit tested. Conditions are the ones the API stored with each reading.
 */
import type { TyreInspection } from "@/lib/graphql/tyre-inspections";

export type HistoryRow = {
  key: string;
  inspectedAt: string;
  positionCode: string;
  serialNo: string | null;
  tread: string | null;
  pressure: string | null;
  wear: string | null;
  tyreCondition: string | null;
  remarks: string | null;
};

export function inspectionHistory(
  inspections: Array<Pick<TyreInspection, "id" | "inspectedAt" | "items">>,
  positionOrder: string[] = [],
): HistoryRow[] {
  const rank = new Map(positionOrder.map((code, i) => [code, i]));
  const order = (code: string) => rank.get(code) ?? Number.MAX_SAFE_INTEGER;
  return [...inspections]
    .sort((a, b) => b.inspectedAt.localeCompare(a.inspectedAt))
    .flatMap((ins) =>
      [...ins.items]
        .sort((a, b) => order(a.positionCode) - order(b.positionCode) || a.positionCode.localeCompare(b.positionCode))
        .map((i) => ({
          key: `${ins.id}:${i.id}`,
          inspectedAt: ins.inspectedAt,
          positionCode: i.positionCode,
          serialNo: i.tyre?.serialNo ?? null,
          tread: i.treadCondition,
          pressure: i.pressureCondition,
          wear: i.wearCondition,
          tyreCondition: i.tyreCondition,
          remarks: i.remarks,
        })),
    );
}
