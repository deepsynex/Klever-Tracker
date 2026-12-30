import { describe, expect, it } from "vitest";
import en from "../../../messages/en.json";
import ar from "../../../messages/ar.json";
import { apiSensorType, detectSensors, SENSOR_CODES, sensorStatus } from "./sensor-detect";

// A Teltonika FMC130 record as stored (data-not-shown-in-app.md §4): built-ins, inputs, analog,
// outputs, and the "no sensor" values for Bluetooth and 1-Wire.
const FULL = {
  ignition: 1,
  movement: 1,
  external_voltage_mv: 14089,
  battery_voltage_mv: 4118,
  io_113: 100,
  gsm_signal: 4,
  gnss_status: 1,
  odometer_m: 1071193,
  io_1: 1,
  io_2: 0,
  io_3: 0,
  io_4: 1,
  io_9: 174,
  io_6: 12400,
  io_179: 0,
  io_180: 1,
  io_380: 0,
  io_25: 32767,
  io_26: 32767,
  io_27: 32767,
  io_28: 32767,
  io_86: 65535,
  io_104: 65535,
  io_106: 65535,
  io_108: 65535,
  io_71: 0,
  io_72: 0,
  io_73: 0,
  io_74: 0,
  io_75: 0,
  io_76: 0,
  io_77: 0,
  io_79: 0,
};
const rec = (recordedAt: string, attrs: Record<string, unknown>) => ({ recordedAt, attributes: JSON.stringify(attrs) });
const byCode = (list: ReturnType<typeof detectSensors>, code: string) => list.find((s) => s.code === code);

describe("detectSensors", () => {
  it("lists built-in sensors and ports by their Teltonika codes, skipping 'no sensor' plug-ins", () => {
    const found = detectSensors([rec("2026-12-30 08:00:00", FULL)]);
    expect(found.map((s) => s.code)).toEqual([
      "ignition",
      "movement",
      "externalVoltage",
      "batteryVoltage",
      "batteryLevel",
      "gsmSignal",
      "gnssStatus",
      "totalOdometer",
      "din1",
      "din2",
      "din3",
      "din4",
      "ain1",
      "ain2",
      "dout1",
      "dout2",
      "dout3",
    ]);
    expect(byCode(found, "externalVoltage")).toMatchObject({ ioIndex: 66, value: 14.089, unit: "volt" });
    expect(byCode(found, "totalOdometer")?.value).toBeCloseTo(1071.193, 3);
    expect(byCode(found, "din4")?.value).toBe(true);
    expect(byCode(found, "ain2")).toMatchObject({ ioIndex: 6, value: 12.4 });
  });

  it("reads named keys or io_<id> keys alike", () => {
    const found = detectSensors([rec("2026-12-30 08:00:00", { io_239: 0, io_66: 12800 })]);
    expect(byCode(found, "ignition")?.value).toBe(false);
    expect(byCode(found, "externalVoltage")?.value).toBeCloseTo(12.8, 3);
  });

  it("detects a Bluetooth temperature/humidity sensor and a 1-Wire probe when they report", () => {
    const found = detectSensors([
      rec("2026-12-30 08:00:00", { ...FULL, io_26: 2350, io_104: 455, io_73: 65486, io_77: 123456 }),
    ]);
    expect(byCode(found, "bleTemp2")).toMatchObject({ ioIndex: 26, value: 23.5, humidity: 45.5 });
    expect(byCode(found, "dallasTemp2")).toMatchObject({ ioIndex: 73, value: -5 }); // 65486 → −50 → −5.0 °C
    expect(byCode(found, "bleTemp1")).toBeUndefined();
  });

  it("uses each sensor's newest reading, skipping beacon-only records", () => {
    const found = detectSensors([
      rec("2026-12-30 07:00:00", { ...FULL, io_1: 0 }),
      rec("2026-12-30 08:05:00", { io_548: "01" }),
      rec("2026-12-30 08:00:00", { ...FULL, io_1: 1 }),
    ]);
    expect(byCode(found, "din1")).toMatchObject({ value: true, recordedAt: "2026-12-30 08:00:00" });
  });

  it("finds nothing without records or readings", () => {
    expect(detectSensors([])).toEqual([]);
    expect(detectSensors([{ recordedAt: "2026-12-30 08:00:00", attributes: null }])).toEqual([]);
    expect(detectSensors([rec("2026-12-30 08:00:00", { io_548: "01" })])).toEqual([]);
  });

  it("every sensor has an official name in English and Arabic", () => {
    const names = (m: typeof en) => m.masters.vm.vehicles.sensor.names as Record<string, string>;
    for (const code of SENSOR_CODES) {
      expect(names(en)[code], code).toBeTruthy();
      expect(names(ar as typeof en)[code], code).toBeTruthy();
    }
  });
});

describe("sensorStatus", () => {
  const now = "2026-12-30 08:20:00";
  it("is stale when the newest reading is older than 30 minutes", () => {
    expect(sensorStatus({ kind: "digital_input", value: true, recordedAt: "2026-12-30 07:40:00" }, null, now)).toBe(
      "stale",
    );
    expect(sensorStatus({ kind: "digital_input", value: true, recordedAt: "2026-12-30 08:00:00" }, null, now)).toBe(
      "ok",
    );
  });
  it("checks a temperature against limits saved earlier", () => {
    const at = "2026-12-30 08:15:00";
    const limits = { lowLimit: 2, highLimit: 8 };
    expect(sensorStatus({ kind: "temperature", value: 1.5, recordedAt: at }, limits, now)).toBe("low");
    expect(sensorStatus({ kind: "ble_temperature_humidity", value: 9, recordedAt: at }, limits, now)).toBe("high");
    expect(sensorStatus({ kind: "temperature", value: 8, recordedAt: at }, limits, now)).toBe("ok");
  });
  it("reads ISO timestamps with a zone too", () => {
    expect(sensorStatus({ kind: "digital_input", value: true, recordedAt: "2026-12-30T08:00:00Z" }, null, now)).toBe(
      "ok",
    );
  });
});

describe("apiSensorType", () => {
  it("maps detected kinds to the API's sensor types; outputs and built-ins have none", () => {
    expect(apiSensorType("analog_input")).toBe("analog_input");
    expect(apiSensorType("digital_output")).toBeNull();
    expect(apiSensorType("built_in")).toBeNull();
  });
});
