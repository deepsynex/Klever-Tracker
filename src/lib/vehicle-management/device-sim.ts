/**
 * The SIM field of the device form. In the API a SIM links to a vehicle, not to a device, so the
 * device's SIM is the one linked to the vehicle it's installed in. The SIM goes where the device
 * goes: installed in another vehicle, the SIM moves with it; taken out of its vehicle, the SIM is
 * unlinked (back to free stock), because the API can't record a SIM against a device in stock.
 * Pure, so the save plan is unit tested.
 */

type SimLink = { id: string; vehicleId: string | null };

/** The form's choice: no SIM, a new SIM typed into the form, or an existing SIM's id. */
export const NO_SIM = "";
export const NEW_SIM = "new";

/** The SIM linked to the vehicle, if any. */
export function simOfVehicle<T extends SimLink>(sims: T[], vehicleId: string | null | undefined): T | null {
  return vehicleId ? (sims.find((s) => s.vehicleId === vehicleId) ?? null) : null;
}

/**
 * SIMs the form may offer: free, usable ones (not in any vehicle; active, not suspended or
 * expired) of the company or of the platform's shared stock (no company), plus whichever is linked now to the chosen vehicle or to the device's
 * saved vehicle (`currentSimId`).
 */
export function selectableSims<T extends SimLink & { companyId: string | null; status?: string | null }>(
  sims: T[],
  companyId: string,
  vehicleId: string,
  currentSimId: string | null,
): T[] {
  const usable = (s: T) => !s.status || s.status === "active";
  return sims.filter(
    (s) =>
      s.id === currentSimId ||
      (!s.vehicleId && usable(s) && (s.companyId === companyId || s.companyId === null)) ||
      (s.companyId === companyId && vehicleId !== "" && s.vehicleId === vehicleId),
  );
}

export type SimPlan = {
  /** SIMs to unlink from their vehicle (vehicleId → null). Sent first. */
  unlink: string[];
  /** An existing SIM to link to the vehicle. */
  link: string | null;
  /** Create the SIM typed into the form, linked to the vehicle. */
  create: boolean;
};

/**
 * What saving the form changes. `currentSimId`: the SIM linked to the device's saved vehicle
 * (null for a new device). `choice`: NO_SIM, NEW_SIM or a SIM id. `vehicleId`: the form's vehicle.
 */
export function planSimChanges({
  sims,
  vehicleId,
  choice,
  currentSimId,
}: {
  sims: SimLink[];
  vehicleId: string;
  choice: string;
  currentSimId: string | null;
}): SimPlan {
  if (!vehicleId) return { unlink: currentSimId ? [currentSimId] : [], link: null, create: false };

  // A vehicle shows one SIM: anything else linked to it (or the SIM that came with the device) comes off.
  const onTarget = simOfVehicle(sims, vehicleId)?.id ?? null;
  const unlink = [...new Set([currentSimId, onTarget])].filter((id): id is string => Boolean(id) && id !== choice);
  const existing = choice !== NO_SIM && choice !== NEW_SIM ? sims.find((s) => s.id === choice) : undefined;
  return {
    unlink,
    link: existing && existing.vehicleId !== vehicleId ? existing.id : null,
    create: choice === NEW_SIM,
  };
}

// ---------------------------------------------------------------------------------------------
// The vehicle's device (Vehicle details → Device & SIM)
// ---------------------------------------------------------------------------------------------

/** The device choice: no device, a new device typed into the form, or an existing device's id. */
export const NO_DEVICE = "";
export const NEW_DEVICE = "new";

/**
 * Devices the vehicle may take: unassigned devices in stock (not in any vehicle, not faulty or
 * retired) of the company or of the platform's shared stock (no company), plus the vehicle's own.
 */
export function selectableDevices<
  T extends { id: string; companyId: string | null; vehicleId: string | null; status?: string | null },
>(devices: T[], companyId: string, vehicleId: string): T[] {
  return devices.filter(
    (d) =>
      d.vehicleId === vehicleId ||
      ((d.companyId === companyId || d.companyId === null) && !d.vehicleId && (!d.status || d.status === "in_stock")),
  );
}

export type DevicePlan = {
  /** The device to take out of the vehicle (back to stock). Sent first. */
  uninstall: string | null;
  /** An existing device to install in the vehicle. */
  install: string | null;
  /** Register the device typed into the form, installed in the vehicle. */
  create: boolean;
  /** The device stays: save its edited details. */
  keep: string | null;
};

/** What saving the Device & SIM tab does to devices. `installedId`: the device in the vehicle now. */
export function planDeviceChanges(installedId: string | null, choice: string): DevicePlan {
  const same = Boolean(installedId) && choice === installedId;
  return {
    uninstall: installedId && !same ? installedId : null,
    install: choice !== NO_DEVICE && choice !== NEW_DEVICE && !same ? choice : null,
    create: choice === NEW_DEVICE,
    keep: same ? installedId : null,
  };
}

/** A device taken out of a vehicle goes back to stock, unless it's marked faulty or retired. */
export function statusAfterUninstall(status: string): string {
  return status === "installed" ? "in_stock" : status;
}
