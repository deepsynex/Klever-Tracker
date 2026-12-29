/**
 * A company's own axle configuration, described the way people think of it (a list of axles, front
 * first: steer, drive or trailer, and how many tyres it has, the same number on each side) and
 * turned into the tyre positions the API stores, in the same naming as the standard layouts:
 * - steer: FR, FL (second steer axle F2R, F2L; twin tyres F2RO … like a drive axle)
 * - drive: D1LO, D1LI, D1RI, D1RO (2 tyres: D1R, D1L)
 * - trailer: T1LO, T1LI, T1RI, T1RO (2 tyres: T1R, T1L)
 * - more than two a side: outer (LO), then middle tyres (LM, or LM1, LM2 … from the outside in), then
 *   inner (LI). The API knows only single / inner / outer placements, so middle tyres are "inner"
 *   and their order comes from sortOrder.
 * Pure, so it's unit tested. Errors are translation keys under `validation.*`.
 */
import type { AxlePosition } from "@/lib/graphql/tyres";
import { axleRows } from "./axle-layout";

export type AxleKindInput = "steer" | "drive" | "trailer";
/** `tyres`: tyres on the axle, both sides together (2 = single, 4 = twin, 6, 8 …). */
export type AxleSpec = { kind: AxleKindInput; tyres: number };

export const AXLE_KINDS: AxleKindInput[] = ["steer", "drive", "trailer"];
/** A truck and its trailer together (e.g. 4 truck axles + 3 trailer axles) fit. */
export const MAX_AXLES = 12;
export const MAX_CONFIG_SPARES = 4;

const PREFIX: Record<AxleKindInput, string> = { steer: "F", drive: "D", trailer: "T" };

/** The tyre positions for a list of axles (front first), with sort order front to back. */
export function buildPositions(axles: AxleSpec[]): AxlePosition[] {
  const seen: Record<AxleKindInput, number> = { steer: 0, drive: 0, trailer: 0 };
  const out: AxlePosition[] = [];
  axles.forEach((axle, i) => {
    seen[axle.kind] += 1;
    const n = seen[axle.kind];
    // The first steer axle keeps the standard short codes (FR, FL).
    const base = axle.kind === "steer" && n === 1 ? "F" : `${PREFIX[axle.kind]}${n}`;
    const axleNo = i + 1;
    const add = (suffix: string, side: AxlePosition["side"], placement: AxlePosition["placement"]) =>
      out.push({ code: `${base}${suffix}`, axleNo, side, placement, sortOrder: out.length + 1 });
    const perSide = tyresPerSide(axle.tyres);
    if (perSide === 1) {
      add("R", "right", "single");
      add("L", "left", "single");
      return;
    }
    // Middle tyres from the outside in: LM (one), or LM1, LM2 … (several).
    const middle = Array.from({ length: perSide - 2 }, (_, j) => (perSide === 3 ? "M" : `M${j + 1}`));
    add("LO", "left", "outer");
    for (const m of middle) add(`L${m}`, "left", "inner");
    add("LI", "left", "inner");
    add("RI", "right", "inner");
    for (const m of [...middle].reverse()) add(`R${m}`, "right", "inner");
    add("RO", "right", "outer");
  });
  return out;
}

/** The axle list behind a saved configuration (to edit it). */
export function axlesFromPositions(positions: AxlePosition[]): AxleSpec[] {
  return axleRows(positions).map((row) => ({
    kind: row.kind === "steer" ? "steer" : row.kind === "trailer" ? "trailer" : "drive",
    tyres: Math.max(row.left.length, row.right.length) * 2,
  }));
}

/** Tyres on each side for an axle’s total (at least one; an odd total is caught by validation). */
export function tyresPerSide(tyres: number): number {
  return Math.max(1, Math.floor(tyres / 2));
}

/** A code to start from: "6x4" style (wheel ends × driven wheel ends), "2x_trailer", or both ("6x4_3x_trailer"). */
export function suggestCode(axles: AxleSpec[]): string {
  if (!axles.length) return "";
  const trailers = axles.filter((a) => a.kind === "trailer").length;
  if (trailers === axles.length) return `${axles.length}x_trailer`;
  const truck = `${(axles.length - trailers) * 2}x${axles.filter((a) => a.kind === "drive").length * 2}`;
  // A truck with its trailer: "6x4_3x_trailer".
  return trailers ? `${truck}_${trailers}x_trailer` : truck;
}

const CODE = /^[a-z0-9][a-z0-9_]*$/;
const norm = (s: string) => s.trim().toLowerCase();

/**
 * Code (lower-case letters, digits, underscores) and name required and not used by another
 * configuration the company can see; 0–4 spares; 1–12 axles, each with an even number of tyres (the
 * same on both sides), at least 2, and no upper limit. A trailer on its own has only trailer axles. A
 * truck has steer axles first and at least one drive axle; a truck with its trailer has the trailer
 * axles last, behind the truck's.
 */
export function validateAxleConfiguration(
  values: { code: string; name: string; spareCount: string },
  axles: AxleSpec[],
  existing: Array<{ id: string; code: string; name: string }>,
  selfId?: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const others = existing.filter((e) => e.id !== selfId);
  const code = norm(values.code);
  if (!code) errors.code = "required";
  else if (!CODE.test(code)) errors.code = "axleCodeFormat";
  else if (others.some((e) => norm(e.code) === code)) errors.code = "duplicateCode";
  const name = norm(values.name);
  if (!name) errors.name = "required";
  else if (others.some((e) => norm(e.name) === name)) errors.name = "duplicateName";
  const spares = Number(values.spareCount);
  if (!/^\d+$/.test(values.spareCount.trim()) || spares > MAX_CONFIG_SPARES) errors.spareCount = "sparesRange";

  if (!axles.length) errors.axles = "axlesRequired";
  else if (axles.length > MAX_AXLES) errors.axles = "axlesMax";
  else if (axles.some((a) => !Number.isInteger(a.tyres) || a.tyres < 2 || a.tyres % 2 !== 0))
    errors.axles = "axleTyresEven";
  else {
    // The truck's axles, then (optionally) its trailer's; a trailer on its own has no truck part.
    const firstTrailer = axles.findIndex((a) => a.kind === "trailer");
    const truck = firstTrailer === -1 ? axles : axles.slice(0, firstTrailer);
    if (firstTrailer !== -1 && axles.slice(firstTrailer).some((a) => a.kind !== "trailer")) {
      errors.axles = "trailerLast";
    } else if (truck.length) {
      const firstDrive = truck.findIndex((a) => a.kind === "drive");
      if (
        truck[0]!.kind !== "steer" ||
        (firstDrive !== -1 && truck.slice(firstDrive).some((a) => a.kind === "steer"))
      ) {
        errors.axles = "steerFirst";
      } else if (firstDrive === -1) errors.axles = "driveRequired";
    }
  }
  return errors;
}
