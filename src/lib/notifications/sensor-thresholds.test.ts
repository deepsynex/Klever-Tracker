import { describe, expect, it } from "vitest";
import { EMPTY_THRESHOLDS, readThreshold, validateThresholds, writeThreshold } from "./sensor-thresholds";

describe("sensor alert thresholds", () => {
  it("reads each rule's threshold from its parameters (battery mV shown as V)", () => {
    expect(readThreshold("temperature_high", '{"max_temperature_c":8}')).toBe("8");
    expect(readThreshold("temperature_low", '{"min_temperature_c":-2.5}')).toBe("-2.5");
    expect(readThreshold("sensor_low_battery", '{"min_voltage_mv":3110}')).toBe("3.11");
    expect(readThreshold("temperature_high", null)).toBe("");
    expect(readThreshold("temperature_high", "not json")).toBe("");
  });

  it("writes the threshold, keeping other parameters, and clears it when blank", () => {
    expect(JSON.parse(writeThreshold("sensor_low_battery", "3.11", null))).toEqual({ min_voltage_mv: 3110 });
    expect(JSON.parse(writeThreshold("temperature_high", "8,5", '{"other":1}'))).toEqual({
      other: 1,
      max_temperature_c: 8.5,
    });
    expect(JSON.parse(writeThreshold("temperature_high", "", '{"max_temperature_c":8}'))).toEqual({});
  });

  it("requires a valid threshold for each selected sensor alert only", () => {
    expect(validateThresholds(["overspeed"], EMPTY_THRESHOLDS)).toEqual({});
    expect(validateThresholds(["temperature_high", "sensor_low_battery"], EMPTY_THRESHOLDS)).toEqual({
      "threshold-temperature_high": "required",
      "threshold-sensor_low_battery": "required",
    });
    expect(
      validateThresholds(["temperature_high", "sensor_low_battery"], {
        ...EMPTY_THRESHOLDS,
        temperature_high: "abc",
        sensor_low_battery: "3110",
      }),
    ).toEqual({ "threshold-temperature_high": "number", "threshold-sensor_low_battery": "voltageRange" });
  });

  it("keeps the low temperature below the high one when both are set", () => {
    const t = { ...EMPTY_THRESHOLDS, temperature_low: "8", temperature_high: "8" };
    expect(validateThresholds(["temperature_low", "temperature_high"], t)).toEqual({
      "threshold-temperature_low": "lowBelowHigh",
    });
    expect(validateThresholds(["temperature_low", "temperature_high"], { ...t, temperature_low: "2" })).toEqual({});
  });
});
