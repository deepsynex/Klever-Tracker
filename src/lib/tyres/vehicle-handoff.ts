/**
 * A customer vehicle to open on the Customer vehicles page, handed over from the Tyres home actions
 * (no query strings in the URL): "edit" opens its form (tyres, products, prices, serials), "axle"
 * its axle drawing (fit, rotate, swap, take off). Taken once: reading it clears it.
 */
export const VEHICLE_HANDOFF_KEY = "kt.tyreVehicle.open";

export type VehicleHandoff = { vehicleId: string; open: "edit" | "axle" };

export function writeVehicleHandoff(handoff: VehicleHandoff): void {
  try {
    window.sessionStorage.setItem(VEHICLE_HANDOFF_KEY, JSON.stringify(handoff));
  } catch {
    // Storage blocked: Customer vehicles just opens its list.
  }
}

/** Parses a stored handoff; anything malformed is ignored. */
export function parseVehicleHandoff(raw: string | null): VehicleHandoff | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<VehicleHandoff>;
    if (typeof v.vehicleId !== "string" || !v.vehicleId) return null;
    if (v.open !== "edit" && v.open !== "axle") return null;
    return { vehicleId: v.vehicleId, open: v.open };
  } catch {
    return null;
  }
}

/** The vehicle handed over, if any, cleared as it's read. */
export function takeVehicleHandoff(): VehicleHandoff | null {
  try {
    const raw = window.sessionStorage.getItem(VEHICLE_HANDOFF_KEY);
    window.sessionStorage.removeItem(VEHICLE_HANDOFF_KEY);
    return parseVehicleHandoff(raw);
  } catch {
    return null;
  }
}
