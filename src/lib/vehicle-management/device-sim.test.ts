import { describe, expect, it } from "vitest";
import {
  NEW_DEVICE,
  NEW_SIM,
  NO_DEVICE,
  NO_SIM,
  planDeviceChanges,
  planSimChanges,
  selectableDevices,
  selectableSims,
  simOfVehicle,
  statusAfterUninstall,
} from "./device-sim";

const sims = [
  { id: "s1", companyId: "7", vehicleId: "10" }, // in vehicle 10 (the device's saved vehicle)
  { id: "s2", companyId: "7", vehicleId: null }, // free
  { id: "s3", companyId: "7", vehicleId: "20" }, // in vehicle 20
  { id: "s4", companyId: "8", vehicleId: null }, // another company's
];

describe("simOfVehicle", () => {
  it("finds the vehicle's SIM", () => {
    expect(simOfVehicle(sims, "10")?.id).toBe("s1");
    expect(simOfVehicle(sims, "30")).toBeNull();
    expect(simOfVehicle(sims, "")).toBeNull();
  });
});

describe("selectableSims", () => {
  it("offers the company's free SIMs, the chosen vehicle's and the device's current one", () => {
    expect(selectableSims(sims, "7", "20", "s1").map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    expect(selectableSims(sims, "7", "", null).map((s) => s.id)).toEqual(["s2"]);
    expect(selectableSims(sims, "8", "", null).map((s) => s.id)).toEqual(["s4"]);
  });

  it("leaves out free SIMs that are suspended or expired", () => {
    const more = [...sims, { id: "s5", companyId: "7", vehicleId: null, status: "suspended" }, { id: "s6", companyId: "7", vehicleId: null, status: "active" }];
    expect(selectableSims(more, "7", "", null).map((s) => s.id)).toEqual(["s2", "s6"]);
  });

  it("also offers free SIMs from the platform's shared stock (no company)", () => {
    const shared = [...sims, { id: "p1", companyId: null, vehicleId: null }, { id: "p2", companyId: null, vehicleId: "40" }];
    expect(selectableSims(shared, "7", "", null).map((s) => s.id)).toEqual(["s2", "p1"]);
    expect(selectableSims(shared, "8", "", null).map((s) => s.id)).toEqual(["s4", "p1"]);
  });
});

describe("planSimChanges", () => {
  it("changes nothing when the device keeps its vehicle and SIM", () => {
    expect(planSimChanges({ sims, vehicleId: "10", choice: "s1", currentSimId: "s1" })).toEqual({ unlink: [], link: null, create: false });
  });

  it("links a free SIM, taking the old one off", () => {
    expect(planSimChanges({ sims, vehicleId: "10", choice: "s2", currentSimId: "s1" })).toEqual({ unlink: ["s1"], link: "s2", create: false });
  });

  it("moves the SIM with the device to another vehicle, replacing that vehicle's SIM", () => {
    expect(planSimChanges({ sims, vehicleId: "20", choice: "s1", currentSimId: "s1" })).toEqual({ unlink: ["s3"], link: "s1", create: false });
  });

  it("keeps the new vehicle's own SIM when that one is chosen", () => {
    expect(planSimChanges({ sims, vehicleId: "20", choice: "s3", currentSimId: "s1" })).toEqual({ unlink: ["s1"], link: null, create: false });
  });

  it("creates a new SIM", () => {
    expect(planSimChanges({ sims, vehicleId: "30", choice: NEW_SIM, currentSimId: null })).toEqual({ unlink: [], link: null, create: true });
    expect(planSimChanges({ sims, vehicleId: "10", choice: NEW_SIM, currentSimId: "s1" })).toEqual({ unlink: ["s1"], link: null, create: true });
  });

  it("removes the SIM when No SIM is chosen", () => {
    expect(planSimChanges({ sims, vehicleId: "10", choice: NO_SIM, currentSimId: "s1" })).toEqual({ unlink: ["s1"], link: null, create: false });
  });

  it("unlinks the SIM when the device comes out of its vehicle", () => {
    expect(planSimChanges({ sims, vehicleId: "", choice: "s1", currentSimId: "s1" })).toEqual({ unlink: ["s1"], link: null, create: false });
    expect(planSimChanges({ sims, vehicleId: "", choice: NO_SIM, currentSimId: null })).toEqual({ unlink: [], link: null, create: false });
  });
});

describe("vehicle device", () => {
  const devices = [
    { id: "d1", companyId: "7", vehicleId: "10" },
    { id: "d2", companyId: "7", vehicleId: null },
    { id: "d3", companyId: "7", vehicleId: "20" },
    { id: "d4", companyId: "8", vehicleId: null },
    { id: "d5", companyId: "7", vehicleId: null, status: "faulty" },
    { id: "d6", companyId: "7", vehicleId: null, status: "retired" },
    { id: "d7", companyId: "7", vehicleId: null, status: "in_stock" },
  ];

  it("offers the vehicle's own device and the company's unassigned ones in stock", () => {
    expect(selectableDevices(devices, "7", "10").map((d) => d.id)).toEqual(["d1", "d2", "d7"]);
    expect(selectableDevices(devices, "8", "30").map((d) => d.id)).toEqual(["d4"]);
  });

  it("also offers unassigned in-stock devices from the platform's shared stock (no company)", () => {
    const shared = [
      ...devices,
      { id: "p1", companyId: null, vehicleId: null, status: "in_stock" },
      { id: "p2", companyId: null, vehicleId: "40", status: "installed" },
      { id: "p3", companyId: null, vehicleId: null, status: "faulty" },
    ];
    expect(selectableDevices(shared, "8", "30").map((d) => d.id)).toEqual(["d4", "p1"]);
  });

  it("plans keeping, swapping, adding and removing the device", () => {
    expect(planDeviceChanges("d1", "d1")).toEqual({ uninstall: null, install: null, create: false, keep: "d1" });
    expect(planDeviceChanges("d1", "d2")).toEqual({ uninstall: "d1", install: "d2", create: false, keep: null });
    expect(planDeviceChanges(null, "d2")).toEqual({ uninstall: null, install: "d2", create: false, keep: null });
    expect(planDeviceChanges("d1", NEW_DEVICE)).toEqual({ uninstall: "d1", install: null, create: true, keep: null });
    expect(planDeviceChanges("d1", NO_DEVICE)).toEqual({ uninstall: "d1", install: null, create: false, keep: null });
    expect(planDeviceChanges(null, NO_DEVICE)).toEqual({ uninstall: null, install: null, create: false, keep: null });
  });

  it("puts an uninstalled device back in stock unless it's faulty or retired", () => {
    expect(statusAfterUninstall("installed")).toBe("in_stock");
    expect(statusAfterUninstall("faulty")).toBe("faulty");
    expect(statusAfterUninstall("retired")).toBe("retired");
  });
});
