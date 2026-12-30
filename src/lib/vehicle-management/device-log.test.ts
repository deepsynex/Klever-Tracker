import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import ar from "../../../messages/ar.json";
import type { DeviceChangeLogRow } from "@/lib/graphql/device-log";
import {
  deviceLogSheet,
  deviceStints,
  EMPTY_FILTERS,
  filterEvents,
  localDay,
  logSummary,
  parseFilters,
  stintMs,
  toEvents,
  unitSearch,
  utcMs,
} from "./device-log";
import { deviceChangeLogsQuery, deviceLogFilterTypes, typeRefString } from "@/lib/graphql/device-log";

let n = 0;
const row = (
  vehicleId: string,
  fieldChanged: string,
  oldValue: string | null,
  newValue: string | null,
  changedAt: string,
  changedBy: string | null = "7",
): DeviceChangeLogRow => ({
  id: String(++n),
  vehicleId,
  fieldChanged,
  oldValue,
  newValue,
  changedBy,
  changedAt,
});

const IMEI = "354002394920951";
const ctx = {
  timeZone: "Asia/Dubai",
  vehicleLabel: (id: string) => `PLATE-${id}`,
  userName: (id: string) => (id === "7" ? "Asha" : id),
};

describe("device rotation log", () => {
  it("pairs a removal and an install of the same unit on another vehicle at the same moment into one move", () => {
    const events = toEvents([
      row("10", "device_removed", IMEI, null, "2026-12-30 08:00:00"),
      row("20", "device_installed", null, IMEI, "2026-12-30 08:00:00"),
    ]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "moved",
      item: "device",
      unit: IMEI,
      fromVehicleId: "10",
      toVehicleId: "20",
      by: "7",
    });
  });

  it("only pairs rows with the same changedAt (the backend writes a move that way)", () => {
    const events = toEvents([
      row("10", "device_removed", IMEI, null, "2026-12-30 08:00:00"),
      row("20", "device_installed", null, IMEI, "2026-12-30 08:00:30"),
    ]);
    expect(events.map((e) => e.kind)).toEqual(["installed", "removed"]);
  });

  it("keeps a system change (changedBy null) as a change with no user", () => {
    const [e] = toEvents([row("10", "sim_installed", null, "8997101", "2026-12-30 08:00:00", null)]);
    expect(e).toMatchObject({ kind: "installed", item: "sim", by: null });
  });

  it("sends only a whole IMEI or ICCID to the API's exact-match filter", () => {
    expect(unitSearch(` ${IMEI} `)).toBe(IMEI);
    expect(unitSearch("89971012345678901234")).toBe("89971012345678901234");
    expect(unitSearch("8997101234567890123F")).toBe("8997101234567890123F");
    expect(unitSearch("35400239")).toBeNull();
    expect(unitSearch("DXB-A 24817")).toBeNull();
  });

  it("declares only the filters the backend has, with its own types, always optional", () => {
    const named = (name: string) => ({ kind: "SCALAR", name });
    const types = deviceLogFilterTypes({
      q: {
        fields: [
          { name: "vehicles", args: [{ name: "imei", type: named("Int") }] },
          {
            name: "deviceChangeLogs",
            args: [
              { name: "first", type: { kind: "NON_NULL", name: null, ofType: named("Int") } },
              { name: "imei", type: named("String") },
              { name: "from", type: { kind: "NON_NULL", name: null, ofType: named("DateTimeTz") } },
              { name: "vehicleId", type: named("ID") },
            ],
          },
        ],
      },
    });
    expect(types).toEqual({ imei: "String", from: "DateTimeTz" });
    const q = deviceChangeLogsQuery(types);
    expect(q).toContain("($first: Int!, $page: Int, $imei: String, $from: DateTimeTz)");
    expect(q).toContain("deviceChangeLogs(first: $first, page: $page, imei: $imei, from: $from)");
    expect(deviceChangeLogsQuery({})).toContain("deviceChangeLogs(first: $first, page: $page)");
    expect(deviceLogFilterTypes(null)).toEqual({});
    expect(
      typeRefString({ kind: "LIST", name: null, ofType: { kind: "NON_NULL", name: null, ofType: named("ID") } }),
    ).toBe("[ID!]");
  });

  it("keeps lone installs and removals, and doesn't pair them hours apart", () => {
    const events = toEvents([
      row("10", "device_removed", IMEI, null, "2026-12-30 08:00:00"),
      row("20", "device_installed", null, IMEI, "2026-12-30 11:00:00"),
      row("30", "sim_installed", null, "8997101", "2026-12-30 09:00:00"),
    ]);
    expect(events.map((e) => e.kind)).toEqual(["installed", "installed", "removed"]);
    expect(events[1]).toMatchObject({ item: "sim", unit: "8997101", toVehicleId: "30" });
  });

  it("reads plain field changes: blank old = install, blank new = removal, both = replacement", () => {
    const events = toEvents([
      row("10", "imei", null, "A1", "2026-12-01 08:00:00"),
      row("10", "imei", "A1", "B2", "2026-12-02 08:00:00"),
      row("10", "iccid", "S1", "", "2026-12-03 08:00:00"),
      row("10", "odometer", "1", "2", "2026-12-03 09:00:00"),
    ]);
    expect(events.map((e) => [e.kind, e.item, e.unit])).toEqual([
      ["removed", "sim", "S1"],
      ["installed", "device", "B2"],
      ["removed", "device", "A1"],
      ["installed", "device", "A1"],
    ]);
  });

  it("lists the vehicles a device has been in, newest first, with an open stint still running", () => {
    const rows = [
      row("10", "device_installed", null, IMEI, "2026-12-01 08:00:00"),
      row("10", "device_removed", IMEI, null, "2026-12-10 08:00:00"),
      row("20", "device_installed", null, IMEI, "2026-12-10 08:01:00"),
    ];
    const stints = deviceStints(rows, IMEI);
    expect(stints).toEqual([
      { vehicleId: "20", from: "2026-12-10 08:01:00", to: null },
      { vehicleId: "10", from: "2026-12-01 08:00:00", to: "2026-12-10 08:00:00" },
    ]);
    expect(stintMs(stints[1], 0)).toBe(9 * 86_400_000);
    expect(stintMs(stints[0], utcMs("2026-12-11 08:01:00"))).toBe(86_400_000);
  });

  it("marks a removal with no install in the log as an unknown start", () => {
    expect(deviceStints([row("10", "device_removed", IMEI, null, "2026-12-05 08:00:00")], IMEI)).toEqual([
      { vehicleId: "10", from: null, to: "2026-12-05 08:00:00" },
    ]);
  });

  it("filters by date in the company's zone, vehicle, kind and text", () => {
    const events = toEvents([
      row("10", "device_installed", null, IMEI, "2026-12-29 21:00:00"), // 30 Dec 01:00 in Dubai
      row("20", "sim_installed", null, "8997101", "2026-12-29 10:00:00", "9"),
    ]);
    expect(localDay("2026-12-29 21:00:00", "Asia/Dubai")).toBe("2026-12-30");
    expect(
      filterEvents(events, { ...EMPTY_FILTERS, from: "2026-12-30", to: "2026-12-30" }, ctx).map((e) => e.unit),
    ).toEqual([IMEI]);
    expect(filterEvents(events, { ...EMPTY_FILTERS, vehicleId: "20" }, ctx).map((e) => e.unit)).toEqual(["8997101"]);
    expect(filterEvents(events, { ...EMPTY_FILTERS, item: "sim" }, ctx)).toHaveLength(1);
    expect(filterEvents(events, { ...EMPTY_FILTERS, text: "plate-10" }, ctx).map((e) => e.unit)).toEqual([IMEI]);
    expect(filterEvents(events, { ...EMPTY_FILTERS, text: "asha" }, ctx).map((e) => e.unit)).toEqual([IMEI]);
  });

  it("sums moves this month, installs, removals and units moved", () => {
    const events = toEvents([
      row("10", "device_removed", IMEI, null, "2026-12-20 08:00:00"),
      row("20", "device_installed", null, IMEI, "2026-12-20 08:00:00"),
      row("30", "device_installed", null, "X", "2026-12-21 08:00:00"),
      row("30", "device_removed", "Y", null, "2026-11-21 08:00:00"),
    ]);
    expect(logSummary(events, "Asia/Dubai", utcMs("2026-12-30 08:00:00"))).toEqual({
      movesThisMonth: 1,
      installs: 1,
      removals: 1,
      unitsMoved: 1,
    });
  });

  it("builds the export rows", () => {
    const events = toEvents([
      row("10", "device_removed", IMEI, null, "2026-12-20 08:00:00"),
      row("20", "device_installed", null, IMEI, "2026-12-20 08:00:00"),
    ]);
    expect(
      deviceLogSheet(events, {
        header: ["Time", "Event", "Type", "IMEI / ICCID", "From", "To", "By"],
        time: (t) => t,
        kind: (k) => k,
        item: (i) => i,
        vehicle: (id) => `PLATE-${id}`,
        user: (id) => (id ? `U${id}` : "System"),
      }),
    ).toEqual([
      ["Time", "Event", "Type", "IMEI / ICCID", "From", "To", "By"],
      ["2026-12-20 08:00:00", "moved", "device", IMEI, "PLATE-10", "PLATE-20", "U7"],
    ]);
  });

  it("reads saved filters safely", () => {
    expect(parseFilters(null)).toEqual(EMPTY_FILTERS);
    expect(parseFilters("{bad")).toEqual(EMPTY_FILTERS);
    expect(parseFilters('{"kind":"moved","item":"x","from":"2026-12-01","to":"30/12"}')).toEqual({
      ...EMPTY_FILTERS,
      kind: "moved",
      from: "2026-12-01",
    });
  });

  it("has every label in English and Arabic", () => {
    const keys = (o: unknown, p = ""): string[] =>
      o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => keys(v, p ? `${p}.${k}` : k)) : [p];
    const enKeys = keys(en.masters.am.deviceLog).sort();
    expect(enKeys.length).toBeGreaterThan(10);
    expect(keys((ar as typeof en).masters.am.deviceLog).sort()).toEqual(enKeys);
  });
});
