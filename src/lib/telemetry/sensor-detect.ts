/**
 * Sensors detected from what a vehicle's tracker reports (`positionHistory.attributes`), so the
 * Sensors tab lists them by itself instead of someone adding them by hand. Teltonika I/O ids and
 * official names, as the backend decodes them (see data-not-shown-in-app.md, one level above
 * web/). Pure, so Vitest can test it.
 *
 * - Built-in sensors and the tracker's ports (inputs, outputs) are listed whenever the data carries
 *   them: the tracker has them, whether or not anything is wired to a port.
 * - Plug-in sensors (Bluetooth and 1-Wire temperature, humidity) are listed only when they send a
 *   real reading; the tracker sends a "no sensor" value (32767, 65535, a zero probe ID) otherwise.
 */
import { parseAttributes, signed16 } from "./device-readings";

/** The API's sensor types, plus outputs and built-in sensors (shown, but not saved as sensors). */
export type DetectedKind =
  "digital_input" | "analog_input" | "temperature" | "ble_temperature_humidity" | "digital_output" | "built_in";

/** How a reading is shown. */
export type SensorUnit =
  | "onOff"
  | "volt"
  | "celsius"
  | "percent"
  | "milliamp"
  | "km"
  | "kmh"
  | "g"
  | "signal"
  | "gnss"
  | "hours"
  | "score"
  | "dop";

export type DetectedSensor = {
  /**
   * Stable code and the translation key of the sensor's official name, e.g. "din1"
   * ("Digital Input 1"), "externalVoltage" ("External Voltage"), "bleTemp1" ("BLE Temperature #1").
   */
  code: string;
  kind: DetectedKind;
  /** The Teltonika I/O id the reading comes from; what a saved sensor's `ioIndex` matches. */
  ioIndex: number;
  value: number | boolean;
  unit: SensorUnit;
  /** Relative humidity, %, for a Bluetooth sensor that sends it. */
  humidity: number | null;
  /** When the newest reading of this sensor was recorded. */
  recordedAt: string;
};

type Reading = { value: number | boolean; humidity?: number | null };
type Def = {
  code: string;
  kind: DetectedKind;
  io: number;
  unit: SensorUnit;
  read: (a: Record<string, unknown>) => Reading | null;
};

const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
/** The I/O value by id, or by the decoder's named key when it stores one instead. */
const ioOf = (a: Record<string, unknown>, id: number, named?: string) =>
  (named !== undefined ? num(a[named]) : null) ?? num(a[`io_${id}`]);

const onOff = (id: number, named?: string) => (a: Record<string, unknown>) => {
  const v = ioOf(a, id, named);
  return v === null ? null : { value: v === 1 };
};
const scaled =
  (id: number, factor: number, named?: string, signed = false) =>
  (a: Record<string, unknown>) => {
    const v = ioOf(a, id, named);
    return v === null ? null : { value: (signed ? signed16(v) : v) * factor };
  };

/** Bluetooth temperature: 0.01 °C, signed; 32767 / −32768 = no sensor. Humidity: 0.1 %, 65535 = none. */
const ble = (tempIo: number, humIo: number) => (a: Record<string, unknown>) => {
  const raw = ioOf(a, tempIo);
  if (raw === null) return null;
  const t = signed16(raw);
  if (t === 32767 || t === -32768) return null;
  const h = ioOf(a, humIo);
  return { value: t / 100, humidity: h === null || h === 65535 ? null : h / 10 };
};

/** 1-Wire (Dallas) temperature: 0.1 °C, listed only when the probe's ID is reported (non-zero). */
const dallas = (tempIo: number, idIo: number) => (a: Record<string, unknown>) => {
  const id = ioOf(a, idIo);
  const raw = ioOf(a, tempIo);
  if (!id || raw === null) return null;
  return { value: signed16(raw) / 10 };
};

/** Teltonika FMB/FMC standard I/O ids, in the order the tab lists them. */
const DEFS: Def[] = [
  // Built-in sensors
  { code: "ignition", kind: "built_in", io: 239, unit: "onOff", read: onOff(239, "ignition") },
  { code: "movement", kind: "built_in", io: 240, unit: "onOff", read: onOff(240, "movement") },
  { code: "externalVoltage", kind: "built_in", io: 66, unit: "volt", read: scaled(66, 0.001, "external_voltage_mv") },
  { code: "batteryVoltage", kind: "built_in", io: 67, unit: "volt", read: scaled(67, 0.001, "battery_voltage_mv") },
  { code: "batteryLevel", kind: "built_in", io: 113, unit: "percent", read: scaled(113, 1) },
  { code: "batteryCurrent", kind: "built_in", io: 68, unit: "milliamp", read: scaled(68, 1, "battery_current_ma") },
  { code: "gsmSignal", kind: "built_in", io: 21, unit: "signal", read: scaled(21, 1, "gsm_signal") },
  { code: "gnssStatus", kind: "built_in", io: 69, unit: "gnss", read: scaled(69, 1, "gnss_status") },
  { code: "gnssHdop", kind: "built_in", io: 182, unit: "dop", read: scaled(182, 0.1, "hdop") },
  { code: "speed", kind: "built_in", io: 24, unit: "kmh", read: scaled(24, 1) },
  { code: "totalOdometer", kind: "built_in", io: 16, unit: "km", read: scaled(16, 0.001, "odometer_m") },
  { code: "tripOdometer", kind: "built_in", io: 199, unit: "km", read: scaled(199, 0.001) },
  { code: "ignitionOnCounter", kind: "built_in", io: 449, unit: "hours", read: scaled(449, 1 / 3600) },
  { code: "ecoScore", kind: "built_in", io: 15, unit: "score", read: scaled(15, 0.01) },
  { code: "axisX", kind: "built_in", io: 17, unit: "g", read: scaled(17, 0.001, undefined, true) },
  { code: "axisY", kind: "built_in", io: 18, unit: "g", read: scaled(18, 0.001, undefined, true) },
  { code: "axisZ", kind: "built_in", io: 19, unit: "g", read: scaled(19, 0.001, undefined, true) },
  { code: "btStatus", kind: "built_in", io: 263, unit: "onOff", read: onOff(263) },
  // Inputs and outputs
  ...[1, 2, 3, 4].map((n): Def => ({ code: `din${n}`, kind: "digital_input", io: n, unit: "onOff", read: onOff(n) })),
  ...(
    [
      [1, 9],
      [2, 6],
    ] as const
  ).map(([n, id]): Def => ({ code: `ain${n}`, kind: "analog_input", io: id, unit: "volt", read: scaled(id, 0.001) })),
  ...(
    [
      [1, 179],
      [2, 180],
      [3, 380],
    ] as const
  ).map(([n, id]): Def => ({ code: `dout${n}`, kind: "digital_output", io: id, unit: "onOff", read: onOff(id) })),
  // Plug-in sensors
  ...(
    [
      [1, 25, 86],
      [2, 26, 104],
      [3, 27, 106],
      [4, 28, 108],
    ] as const
  ).map(([n, t, h]): Def => ({
    code: `bleTemp${n}`,
    kind: "ble_temperature_humidity",
    io: t,
    unit: "celsius",
    read: ble(t, h),
  })),
  ...(
    [
      [1, 72, 76],
      [2, 73, 77],
      [3, 74, 79],
      [4, 75, 71],
    ] as const
  ).map(([n, t, id]): Def => ({
    code: `dallasTemp${n}`,
    kind: "temperature",
    io: t,
    unit: "celsius",
    read: dallas(t, id),
  })),
];

/** Every sensor code the tab can show (each needs a translated official name). */
export const SENSOR_CODES = DEFS.map((d) => d.code);

/**
 * Every sensor any of the records reports, with its newest reading. Records may come in any order;
 * beacon-only records (no I/O values) are simply skipped.
 */
export function detectSensors(records: Array<{ recordedAt: string; attributes?: string | null }>): DetectedSensor[] {
  const newestFirst = [...records].sort((a, b) => b.recordedAt.localeCompare(a.recordedAt));
  const parsed = newestFirst.map((r) => ({ at: r.recordedAt, a: parseAttributes(r.attributes) }));
  const found: DetectedSensor[] = [];
  for (const def of DEFS) {
    for (const { at, a } of parsed) {
      const reading = def.read(a);
      if (!reading) continue;
      found.push({
        code: def.code,
        kind: def.kind,
        ioIndex: def.io,
        value: reading.value,
        unit: def.unit,
        humidity: reading.humidity ?? null,
        recordedAt: at,
      });
      break;
    }
  }
  return found;
}

/** The API's sensor type a detected sensor is saved as (null: outputs and built-ins aren't saved). */
export function apiSensorType(kind: DetectedKind): string | null {
  return kind === "digital_output" || kind === "built_in" ? null : kind;
}

/** API timestamps are UTC, as "yyyy-MM-dd HH:mm:ss" or ISO (with or without a zone). */
const utcMs = (t: string) => {
  const iso = t.trim().replace(" ", "T");
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
};

export type SensorStatus = "ok" | "low" | "high" | "stale";

/**
 * A detected sensor's state: "stale" when its newest reading is older than `staleMinutes` (the
 * device has stopped sending it); for a temperature with limits, "low" / "high" outside them.
 */
export function sensorStatus(
  s: Pick<DetectedSensor, "value" | "recordedAt" | "kind">,
  limits: { lowLimit: number | null; highLimit: number | null } | null,
  nowUtc: string,
  staleMinutes = 30,
): SensorStatus {
  const age = (utcMs(nowUtc) - utcMs(s.recordedAt)) / 60_000;
  if (Number.isFinite(age) && age > staleMinutes) return "stale";
  if (typeof s.value === "number" && limits && (s.kind === "temperature" || s.kind === "ble_temperature_humidity")) {
    if (limits.lowLimit !== null && s.value < limits.lowLimit) return "low";
    if (limits.highLimit !== null && s.value > limits.highLimit) return "high";
  }
  return "ok";
}
