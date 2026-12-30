import { describe, expect, it } from "vitest";
import { parseVehicleHandoff } from "./vehicle-handoff";

describe("parseVehicleHandoff", () => {
  it("reads a stored handoff", () => {
    expect(parseVehicleHandoff('{"vehicleId":"16","open":"axle"}')).toEqual({ vehicleId: "16", open: "axle" });
    expect(parseVehicleHandoff('{"vehicleId":"16","open":"edit"}')).toEqual({ vehicleId: "16", open: "edit" });
  });
  it("ignores anything missing or malformed", () => {
    for (const raw of [
      null,
      "",
      "not json",
      '{"open":"edit"}',
      '{"vehicleId":"16","open":"delete"}',
      '{"vehicleId":""}',
    ]) {
      expect(parseVehicleHandoff(raw)).toBeNull();
    }
  });
});
