/**
 * Device stock: GPS devices and SIMs added in bulk (typed rows or an Excel sheet) into a company's
 * stock, not into a vehicle. A vehicle then takes one from the Device & SIM tab's dropdowns.
 * Pure, so Vitest can test it.
 */
import type { SheetCell } from "@/lib/account-management/driver-sheet";
import { isRealisticDate } from "@/lib/account-management/validation";
import { isValidPhone, normalizeImei, type Errors } from "@/lib/vehicle-management/validation";

/** The most rows one save (or one sheet) may add. */
export const MAX_STOCK_ROWS = 500;

export type DeviceDraft = {
  imei: string;
  model: string;
  protocol: string;
  shipmentBatch: string;
  warrantyExpiresAt: string;
};
export type SimDraft = { iccid: string; simNumber: string; provider: string };
export type StockKind = "devices" | "sims";

export const EMPTY_DEVICE: DeviceDraft = {
  imei: "",
  model: "",
  protocol: "",
  shipmentBatch: "",
  warrantyExpiresAt: "",
};
export const EMPTY_SIM: SimDraft = { iccid: "", simNumber: "", provider: "" };

/** The fields "Apply to all rows" can fill (the unit's own number differs per row). */
export const SHARED_DEVICE_FIELDS = ["model", "protocol", "shipmentBatch", "warrantyExpiresAt"] as const;
export const SHARED_SIM_FIELDS = ["provider"] as const;

export const normalizeIccid = (v: string) => v.replace(/\s+/g, "").toUpperCase();

const blank = (o: Record<string, string>) => Object.values(o).every((v) => !v.trim());

/** Rows with anything typed in them (empty rows are ignored on save). */
export function filledRows<T extends Record<string, string>>(rows: T[]): T[] {
  return rows.filter((r) => !blank(r));
}

/** Sets each non-empty shared value on every row (blank shared fields leave the rows alone). */
export function applyToAll<T extends Record<string, string>>(rows: T[], shared: Partial<T>): T[] {
  const set = Object.fromEntries(
    Object.entries(shared).filter(([, v]) => typeof v === "string" && v.trim()),
  ) as Partial<T>;
  return rows.map((r) => ({ ...r, ...set }));
}

/**
 * Text pasted into a number field, split into one number per row: newlines, commas, semicolons
 * and tabs separate them. One value → null (a normal paste).
 */
export function splitPasted(text: string): string[] | null {
  const parts = text
    .split(/[\r\n,;\t]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 1 ? parts : null;
}

/** Numbers typed or pasted into the list box: one per line (commas, semicolons and tabs also split). */
export function splitNumbers(text: string): string[] {
  return text
    .split(/[\r\n,;\t]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * The rows to add: one per typed number, with the shared details; then the file's rows, each
 * empty cell filled from the shared details (a value in the file wins).
 */
export function buildStockRows<T extends Record<string, string>>(
  mainKey: string,
  empty: T,
  numbers: string[],
  shared: Partial<T>,
  fileRows: T[],
): T[] {
  const set = Object.fromEntries(
    Object.entries(shared).filter(([k, v]) => k !== mainKey && typeof v === "string" && v.trim()),
  ) as Record<string, string>;
  const typed = numbers.map((n) => n.trim()).filter(Boolean).map((n) => ({ ...empty, ...set, [mainKey]: n }) as T);
  const fromFile = filledRows(fileRows).map((r) => {
    const out: Record<string, string> = { ...r };
    for (const [k, v] of Object.entries(set)) if (!out[k]?.trim()) out[k] = v;
    return out as T;
  });
  return [...typed, ...fromFile];
}

/** Each device row's problems (keyed by row index), checked against the registered devices and the other rows. */
export function validateDeviceRows(rows: DeviceDraft[], existing: Array<{ imei: string }>): Record<number, Errors> {
  const taken = new Set(existing.map((d) => normalizeImei(d.imei)));
  const seen = new Set<string>();
  const out: Record<number, Errors> = {};
  rows.forEach((r, i) => {
    const errors: Errors = {};
    const imei = normalizeImei(r.imei);
    if (!imei) errors.imei = "required";
    else if (!/^\d{15}$/.test(imei)) errors.imei = "imei";
    else if (taken.has(imei)) errors.imei = "duplicateImei";
    else if (seen.has(imei)) errors.imei = "duplicateInList";
    if (imei) seen.add(imei);
    if (r.warrantyExpiresAt && !isRealisticDate(r.warrantyExpiresAt)) errors.warrantyExpiresAt = "date";
    for (const k of ["model", "protocol", "shipmentBatch"] as const)
      if (r[k].trim().length > 100) errors[k] = "tooLong";
    if (Object.keys(errors).length) out[i] = errors;
  });
  return out;
}

/** Each SIM row's problems: ICCID 18–22 digits (an F at the end allowed), unique; the number a phone number. */
export function validateSimRows(rows: SimDraft[], existing: Array<{ iccid: string }>): Record<number, Errors> {
  const taken = new Set(existing.map((s) => normalizeIccid(s.iccid)));
  const seen = new Set<string>();
  const out: Record<number, Errors> = {};
  rows.forEach((r, i) => {
    const errors: Errors = {};
    const iccid = normalizeIccid(r.iccid);
    if (!iccid) errors.iccid = "required";
    else if (!/^\d{18,22}F?$/.test(iccid)) errors.iccid = "iccid";
    else if (taken.has(iccid)) errors.iccid = "duplicateIccid";
    else if (seen.has(iccid)) errors.iccid = "duplicateInList";
    if (iccid) seen.add(iccid);
    if (r.simNumber.trim() && !isValidPhone(r.simNumber)) errors.simNumber = "phone";
    if (r.provider.trim().length > 100) errors.provider = "tooLong";
    if (Object.keys(errors).length) out[i] = errors;
  });
  return out;
}

/**
 * createDevice variables for a stock device: in no vehicle, "in stock". `companyId` null puts it in
 * the platform's shared stock; it gets the vehicle's company when it's fitted to one.
 */
export function deviceVariables(r: DeviceDraft, companyId: string | null): Record<string, unknown> {
  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  return {
    companyId,
    imei: normalizeImei(r.imei),
    model: opt(r.model),
    protocol: opt(r.protocol),
    shipmentBatch: opt(r.shipmentBatch),
    warrantyExpiresAt: opt(r.warrantyExpiresAt),
    status: "in_stock",
  };
}

/** createSim variables for a stock SIM: in no vehicle, active; `companyId` null = the platform's shared stock. */
export function simVariables(r: SimDraft, companyId: string | null): Record<string, unknown> {
  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  return {
    companyId,
    iccid: normalizeIccid(r.iccid),
    simNumber: opt(r.simNumber),
    provider: opt(r.provider),
    status: "active",
  };
}

// ---------------------------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------------------------

/** Sheet columns: header text (as in the template) → draft field. The first one is required. */
export const DEVICE_COLUMNS = [
  ["IMEI", "imei"],
  ["Model", "model"],
  ["Protocol", "protocol"],
  ["Shipment batch", "shipmentBatch"],
  ["Warranty expires (YYYY-MM-DD)", "warrantyExpiresAt"],
] as const;
export const SIM_COLUMNS = [
  ["ICCID", "iccid"],
  ["SIM number", "simNumber"],
  ["Provider", "provider"],
] as const;

/** The template to download: the header and one example row. */
export function stockTemplate(kind: StockKind): string[][] {
  return kind === "devices"
    ? [
        DEVICE_COLUMNS.map(([h]) => h),
        ["356307042441013", "Teltonika FMC130", "Codec 8 Extended", "Batch 2026-12", "2028-12-31"],
      ]
    : [SIM_COLUMNS.map(([h]) => h), ["8997101234567890123", "+971 50 123 4567", "du"]];
}

const headerKey = (h: unknown) =>
  String(h ?? "")
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z]/g, "");

/**
 * A cell as text. Long numbers typed into Excel are stored as numbers: an IMEI (15 digits) survives,
 * but an ICCID (19+ digits) is rounded and can't be read back, so it's reported as `lossy`.
 */
export function cellText(cell: SheetCell): { text: string; lossy: boolean } {
  if (cell === null || cell === undefined) return { text: "", lossy: false };
  if (cell instanceof Date)
    return { text: Number.isNaN(cell.getTime()) ? "" : cell.toISOString().slice(0, 10), lossy: false };
  if (typeof cell === "number") {
    if (Number.isInteger(cell) && !Number.isSafeInteger(cell)) return { text: "", lossy: true };
    return { text: String(cell), lossy: false };
  }
  return { text: String(cell).trim(), lossy: false };
}

export type ParsedSheet<T> = {
  rows: T[];
  /** 1-based sheet row numbers whose number cell Excel rounded (format the column as Text). */
  lossyRows: number[];
};

/**
 * Uploaded sheet → drafts, matched by header (case, spaces and "(…)" hints ignored, so the column
 * order doesn't matter). Empty rows are skipped. null when the IMEI / ICCID column is missing.
 */
export function parseStockSheet(kind: "devices", sheet: SheetCell[][]): ParsedSheet<DeviceDraft> | null;
export function parseStockSheet(kind: "sims", sheet: SheetCell[][]): ParsedSheet<SimDraft> | null;
export function parseStockSheet(kind: StockKind, sheet: SheetCell[][]): ParsedSheet<DeviceDraft | SimDraft> | null {
  const columns: ReadonlyArray<readonly [string, string]> = kind === "devices" ? DEVICE_COLUMNS : SIM_COLUMNS;
  const [header, ...body] = sheet;
  if (!header) return null;
  const index = new Map(header.map((h, i) => [headerKey(h), i]));
  const at = columns.map(([h, key]) => [key, index.get(headerKey(h))] as const);
  if (at[0][1] === undefined) return null;
  const rows: Array<DeviceDraft | SimDraft> = [];
  const lossyRows: number[] = [];
  body.forEach((line, i) => {
    const draft: Record<string, string> = { ...(kind === "devices" ? EMPTY_DEVICE : EMPTY_SIM) };
    let lossy = false;
    for (const [key, col] of at) {
      if (col === undefined) continue;
      const c = cellText(line?.[col]);
      draft[key] = c.text;
      lossy ||= c.lossy;
    }
    if (lossy) lossyRows.push(i + 2);
    else if (!blank(draft)) rows.push(draft as DeviceDraft | SimDraft);
  });
  return { rows, lossyRows };
}
