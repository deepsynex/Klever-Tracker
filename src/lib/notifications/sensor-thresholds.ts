/**
 * Thresholds for the EYE sensor alerts (temperature_high, temperature_low, sensor_low_battery): each
 * rule keeps its own in `AlertRule.parameters`, a JSON string (max_temperature_c, min_temperature_c,
 * min_voltage_mv). The form shows the battery threshold in volts; the API takes millivolts. Pure, so
 * Vitest can test it.
 */

export const THRESHOLD_EVENTS = ["temperature_high", "temperature_low", "sensor_low_battery"] as const;
export type ThresholdEvent = (typeof THRESHOLD_EVENTS)[number];
/** Form values as typed: °C for temperatures, volts for the battery. */
export type Thresholds = Record<ThresholdEvent, string>;
export const EMPTY_THRESHOLDS: Thresholds = { temperature_high: "", temperature_low: "", sensor_low_battery: "" };

const PARAM: Record<ThresholdEvent, string> = {
  temperature_high: "max_temperature_c",
  temperature_low: "min_temperature_c",
  sensor_low_battery: "min_voltage_mv",
};

export const isThresholdEvent = (code: string | null | undefined): code is ThresholdEvent =>
  (THRESHOLD_EVENTS as readonly string[]).includes(code ?? "");

function parse(parameters: string | null | undefined): Record<string, unknown> {
  if (!parameters) return {};
  try {
    const p: unknown = JSON.parse(parameters);
    return p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const toNumber = (v: string) => {
  const s = v.trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** A rule's threshold as form text ("" when it has none). */
export function readThreshold(code: ThresholdEvent, parameters: string | null | undefined): string {
  const v = parse(parameters)[PARAM[code]];
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n)) return "";
  return code === "sensor_low_battery" ? String(Math.round(n) / 1000) : String(n);
}

/** The rule's `parameters` with its threshold set, keeping any other keys it already had. */
export function writeThreshold(code: ThresholdEvent, value: string, previous: string | null | undefined): string {
  const n = toNumber(value);
  const params = parse(previous);
  if (n === null) delete params[PARAM[code]];
  else params[PARAM[code]] = code === "sensor_low_battery" ? Math.round(n * 1000) : n;
  return JSON.stringify(params);
}

/**
 * Each selected sensor alert needs its threshold: temperatures from −60 to 150 °C, the battery from
 * 0.5 to 5 V, and a low temperature below the high one. Keys are `threshold-<code>`; values are
 * translation keys under `masters.vm.notificationRules.thresholds.errors`.
 */
export function validateThresholds(selected: string[], t: Thresholds): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const code of THRESHOLD_EVENTS) {
    if (!selected.includes(code)) continue;
    const n = toNumber(t[code]);
    if (!t[code].trim()) errors[`threshold-${code}`] = "required";
    else if (n === null) errors[`threshold-${code}`] = "number";
    else if (code === "sensor_low_battery" ? n < 0.5 || n > 5 : n < -60 || n > 150) {
      errors[`threshold-${code}`] = code === "sensor_low_battery" ? "voltageRange" : "temperatureRange";
    }
  }
  const lo = toNumber(t.temperature_low);
  const hi = toNumber(t.temperature_high);
  if (
    selected.includes("temperature_low") &&
    selected.includes("temperature_high") &&
    lo !== null &&
    hi !== null &&
    !errors["threshold-temperature_low"] &&
    !errors["threshold-temperature_high"] &&
    lo >= hi
  ) {
    errors["threshold-temperature_low"] = "lowBelowHigh";
  }
  return errors;
}
