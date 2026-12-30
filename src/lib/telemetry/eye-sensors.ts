/**
 * Pure helpers for the EYE sensors (Bluetooth temperature/humidity tags), so Vitest can test them.
 */

/** API timestamps are UTC: "yyyy-MM-dd HH:mm:ss" without a zone, or ISO. */
export function utcMs(t: string): number {
  const iso = t.trim().replace(" ", "T");
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

/** The API's guidance: a sensor reports about every 5 minutes; older than ~15 means it stopped. */
export const NOT_REPORTING_MINUTES = 15;

export type EyeStatus = "ok" | "low" | "high" | "notReporting" | "noReading";

/** The sensor's state: not reporting (no reading, or an old one), or the temperature against its limits. */
export function eyeStatus(
  reading: { recordedAt: string; temperatureC: number | null } | null,
  limits: { lowLimit: number | null; highLimit: number | null },
  nowMs: number,
): EyeStatus {
  if (!reading) return "noReading";
  const age = (nowMs - utcMs(reading.recordedAt)) / 60_000;
  if (!Number.isFinite(age) || age > NOT_REPORTING_MINUTES) return "notReporting";
  return tempBand(reading.temperatureC, limits) ?? "ok";
}

/** "low" / "high" when the temperature is outside the limits that are set, else null. */
export function tempBand(
  temperatureC: number | null,
  { lowLimit, highLimit }: { lowLimit: number | null; highLimit: number | null },
): "low" | "high" | null {
  if (temperatureC === null) return null;
  if (lowLimit !== null && temperatureC < lowLimit) return "low";
  if (highLimit !== null && temperatureC > highLimit) return "high";
  return null;
}

/** "+04:00": the zone's UTC offset at that moment. */
export function zoneOffset(timeZone: string, at: Date): string {
  const name =
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
      .formatToParts(at)
      .find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{1,2})(?::?(\d{2}))?/.exec(name);
  return m ? `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}` : "+00:00";
}

/** A calendar day (yyyy-MM-dd) in the company's zone, as the API's from / to with the zone's offset. */
export function dayRange(day: string, timeZone: string): { from: string; to: string } {
  const offset = zoneOffset(timeZone, new Date(`${day}T12:00:00Z`));
  return { from: `${day}T00:00:00${offset}`, to: `${day}T23:59:59${offset}` };
}

/** Today's date (yyyy-MM-dd) in the zone. */
export function todayIn(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
