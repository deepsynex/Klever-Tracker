import { describe, expect, it } from "vitest";
import { dayRange, eyeStatus, tempBand, todayIn, utcMs, zoneOffset } from "./eye-sensors";

const limits = { lowLimit: 2, highLimit: 8 };

describe("EYE sensors", () => {
  it("reads recordedAt as UTC (no zone) or ISO", () => {
    expect(utcMs("2026-12-30 01:59:24")).toBe(Date.UTC(2026, 11, 30, 1, 59, 24));
    expect(utcMs("2026-12-30T01:59:24+05:30")).toBe(Date.UTC(2026, 11, 29, 20, 29, 24));
  });

  it("marks a sensor not reporting after 15 minutes, or without a reading", () => {
    const now = utcMs("2026-12-30 02:20:00");
    expect(eyeStatus({ recordedAt: "2026-12-30 02:10:00", temperatureC: 5 }, limits, now)).toBe("ok");
    expect(eyeStatus({ recordedAt: "2026-12-30 02:04:00", temperatureC: 5 }, limits, now)).toBe("notReporting");
    expect(eyeStatus(null, limits, now)).toBe("noReading");
  });

  it("checks the temperature against the limits that are set", () => {
    expect(tempBand(1.9, limits)).toBe("low");
    expect(tempBand(8.1, limits)).toBe("high");
    expect(tempBand(8, limits)).toBeNull();
    expect(tempBand(50, { lowLimit: null, highLimit: null })).toBeNull();
    expect(tempBand(null, limits)).toBeNull();
  });

  it("sends from/to with the company zone's offset", () => {
    expect(zoneOffset("Asia/Kolkata", new Date())).toBe("+05:30");
    expect(zoneOffset("Asia/Dubai", new Date())).toBe("+04:00");
    expect(zoneOffset("UTC", new Date())).toBe("+00:00");
    expect(dayRange("2026-12-29", "Asia/Kolkata")).toEqual({
      from: "2026-12-29T00:00:00+05:30",
      to: "2026-12-29T23:59:59+05:30",
    });
    expect(todayIn("Asia/Dubai", new Date("2026-12-29T21:00:00Z"))).toBe("2026-12-30");
  });
});
