import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import ar from "../../../messages/ar.json";
import {
  applyToAll,
  buildStockRows,
  cellText,
  deviceVariables,
  EMPTY_DEVICE,
  EMPTY_SIM,
  filledRows,
  parseStockSheet,
  simVariables,
  splitNumbers,
  splitPasted,
  stockTemplate,
  validateDeviceRows,
  validateSimRows,
} from "./device-stock";

const dev = (imei: string, more: Partial<typeof EMPTY_DEVICE> = {}) => ({ ...EMPTY_DEVICE, imei, ...more });
const sim = (iccid: string, more: Partial<typeof EMPTY_SIM> = {}) => ({ ...EMPTY_SIM, iccid, ...more });

describe("device stock", () => {
  it("checks each device row: 15-digit IMEI, not registered, not repeated, a real warranty date", () => {
    const errors = validateDeviceRows(
      [
        dev("356307 042441013"),
        dev("12345"),
        dev("354002394920951"),
        dev("356307042441013"),
        dev("", { model: "FMC130" }),
        dev("356307042441021", { warrantyExpiresAt: "1999-01-01" }),
      ],
      [{ imei: "354002394920951" }],
    );
    expect(errors).toEqual({
      1: { imei: "imei" },
      2: { imei: "duplicateImei" },
      3: { imei: "duplicateInList" },
      4: { imei: "required" },
      5: { warrantyExpiresAt: "date" },
    });
  });

  it("checks each SIM row: ICCID 18–22 digits (F allowed at the end), unique; the number a phone", () => {
    const errors = validateSimRows(
      [
        sim("8997 1012 3456 7890 123"),
        sim("8997101234567890123"),
        sim("123"),
        sim("8997101234567890124f", { simNumber: "abc" }),
      ],
      [{ iccid: "8997101234567890999" }],
    );
    expect(errors).toEqual({ 1: { iccid: "duplicateInList" }, 2: { iccid: "iccid" }, 3: { simNumber: "phone" } });
  });

  it("adds stock units to the company, in no vehicle, without blank fields", () => {
    expect(deviceVariables(dev(" 356307042441013 ", { model: " FMC130 " }), "7")).toEqual({
      companyId: "7",
      imei: "356307042441013",
      model: "FMC130",
      protocol: undefined,
      shipmentBatch: undefined,
      warrantyExpiresAt: undefined,
      status: "in_stock",
    });
    expect(simVariables(sim("8997101234567890123f", { provider: "du" }), "7")).toEqual({
      companyId: "7",
      iccid: "8997101234567890123F",
      simNumber: undefined,
      provider: "du",
      status: "active",
    });
  });

  it("fills shared values into every row and ignores empty rows", () => {
    const rows = applyToAll([dev("1"), dev("2", { model: "Old" })], { model: "FMC130", protocol: "" });
    expect(rows.map((r) => [r.model, r.protocol])).toEqual([
      ["FMC130", ""],
      ["FMC130", ""],
    ]);
    expect(filledRows([dev(""), dev("1"), EMPTY_DEVICE])).toHaveLength(1);
  });

  it("splits a pasted list into one number per row", () => {
    expect(splitPasted("356307042441013\r\n356307042441021, 356307042441039")).toEqual([
      "356307042441013",
      "356307042441021",
      "356307042441039",
    ]);
    expect(splitPasted("356307042441013")).toBeNull();
  });

  it("reads a sheet by its headers, in any order, and reports rounded ICCIDs", () => {
    const devices = parseStockSheet("devices", [
      ["model", "IMEI ", "Warranty expires"],
      ["FMC130", 356307042441013, new Date("2028-12-31T00:00:00Z")],
      [null, null, null],
      ["", "356307042441021", ""],
    ]);
    expect(devices?.rows).toEqual([
      dev("356307042441013", { model: "FMC130", warrantyExpiresAt: "2028-12-31" }),
      dev("356307042441021"),
    ]);
    expect(parseStockSheet("devices", [["Model"], ["x"]])).toBeNull();

    const sims = parseStockSheet("sims", [
      ["ICCID", "SIM number"],
      [8997101234567890123, "0501234567"],
      ["8997101234567890124", ""],
    ]);
    expect(sims).toEqual({ rows: [sim("8997101234567890124")], lossyRows: [2] });
    expect(cellText(8997101234567890123).lossy).toBe(true);
  });

  it("offers templates whose headers the parser reads back", () => {
    for (const kind of ["devices", "sims"] as const) {
      const parsed =
        kind === "devices" ? parseStockSheet(kind, stockTemplate(kind)) : parseStockSheet(kind, stockTemplate(kind));
      expect(parsed?.rows).toHaveLength(1);
    }
  });

  it("has every label in English and Arabic", () => {
    const keys = (o: unknown, p = ""): string[] =>
      o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => keys(v, `${p}${k}.`)) : [p];
    expect(keys(ar.masters.vm.deviceStock).sort()).toEqual(keys(en.masters.vm.deviceStock).sort());
    for (const k of ["duplicateInList", "numberAsText"] as const) {
      expect(en.validation[k]).toBeTruthy();
      expect(ar.validation[k]).toBeTruthy();
    }
  });
});

describe("buildStockRows", () => {
  it("makes one row per listed number with the shared details, then fills the file rows' empty cells", () => {
    expect(splitNumbers(" 111\n\n222, 333 ")).toEqual(["111", "222", "333"]);
    const file = [
      { ...EMPTY_DEVICE, imei: "444", model: "FMB920" },
      { ...EMPTY_DEVICE, imei: "555" },
      { ...EMPTY_DEVICE },
    ];
    const rows = buildStockRows("imei", EMPTY_DEVICE, ["111", " 222 "], { model: "FMC130", protocol: "", imei: "999" }, file);
    expect(rows.map((r) => [r.imei, r.model])).toEqual([
      ["111", "FMC130"],
      ["222", "FMC130"],
      ["444", "FMB920"],
      ["555", "FMC130"],
    ]);
    expect(rows[0].protocol).toBe("");
  });
});
