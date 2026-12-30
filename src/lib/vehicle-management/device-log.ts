/**
 * The device rotation log: GPS devices (IMEI) and SIMs (ICCID) installed in, removed from and moved
 * between vehicles, built from `DeviceChangeLog` rows. Pure, so Vitest can test it.
 *
 * Rows the backend writes (one per vehicle affected):
 * - `device_installed` / `device_removed` / `sim_installed` / `sim_removed`, with the IMEI or ICCID
 *   in `newValue` (installed) or `oldValue` (removed);
 * - or a plain field change (`device`, `imei`, `device_id`, `sim`, `iccid`, `sim_id`, …) with
 *   `oldValue` → `newValue`: a blank old value is an install, a blank new one a removal, both set a
 *   replacement (the old one out, the new one in).
 * A removal from one vehicle and an install of the same unit on another at the same `changedAt` is
 * one move: "Moved A → B" (that's how the backend writes a move). `changedBy` null is a system change.
 */
import type { DeviceChangeLogRow } from "@/lib/graphql/device-log";

export type LogItem = "device" | "sim";
export type LogKind = "moved" | "installed" | "removed";

/** One unit going into or out of one vehicle. */
type Step = {
  id: string;
  at: string;
  item: LogItem;
  unit: string;
  vehicleId: string;
  dir: "in" | "out";
  by: string | null;
};

export type DeviceEvent = {
  /** The row id(s) the event comes from. */
  id: string;
  at: string;
  kind: LogKind;
  item: LogItem;
  /** IMEI or ICCID. */
  unit: string;
  fromVehicleId: string | null;
  toVehicleId: string | null;
  by: string | null;
};

/** API timestamps are UTC: "yyyy-MM-dd HH:mm:ss" without a zone, or ISO. */
export function utcMs(t: string): number {
  const iso = t.trim().replace(" ", "T");
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

const clean = (v: string | null) => (v ?? "").trim();

function itemOf(field: string): LogItem | null {
  const f = field.toLowerCase();
  if (f.startsWith("sim") || f.includes("iccid")) return "sim";
  if (f.startsWith("device") || f.includes("imei") || f.includes("tracker")) return "device";
  return null;
}

/** A row's steps: one for an install or removal, two for a replacement; none for other fields. */
function stepsOf(r: DeviceChangeLogRow): Step[] {
  const item = itemOf(r.fieldChanged);
  if (!item) return [];
  const f = r.fieldChanged.toLowerCase();
  const base = { id: r.id, at: r.changedAt, item, vehicleId: r.vehicleId, by: r.changedBy };
  const oldV = clean(r.oldValue);
  const newV = clean(r.newValue);
  if (f.endsWith("_installed")) return newV || oldV ? [{ ...base, unit: newV || oldV, dir: "in" }] : [];
  if (f.endsWith("_removed")) return oldV || newV ? [{ ...base, unit: oldV || newV, dir: "out" }] : [];
  const steps: Step[] = [];
  if (oldV && oldV !== newV) steps.push({ ...base, unit: oldV, dir: "out" });
  if (newV && newV !== oldV) steps.push({ ...base, unit: newV, dir: "in" });
  return steps;
}

/** Steps oldest first (removals before installs at the same moment). */
function stepsOldestFirst(rows: DeviceChangeLogRow[]): Step[] {
  return rows
    .flatMap(stepsOf)
    .sort(
      (a, b) => utcMs(a.at) - utcMs(b.at) || (a.dir === b.dir ? Number(a.id) - Number(b.id) : a.dir === "out" ? -1 : 1),
    );
}

/** The log's events, newest first; a removal and an install of the same unit elsewhere at the same moment is one move. */
export function toEvents(rows: DeviceChangeLogRow[]): DeviceEvent[] {
  const steps = stepsOldestFirst(rows);
  const used = new Set<number>();
  const events: DeviceEvent[] = [];
  steps.forEach((s, i) => {
    if (used.has(i)) return;
    used.add(i);
    if (s.dir === "out") {
      const j = steps.findIndex(
        (o, k) =>
          !used.has(k) &&
          o.dir === "in" &&
          o.item === s.item &&
          o.unit === s.unit &&
          o.vehicleId !== s.vehicleId &&
          utcMs(o.at) === utcMs(s.at),
      );
      if (j >= 0) {
        used.add(j);
        const to = steps[j];
        events.push({
          id: `${s.id}-${to.id}`,
          at: to.at,
          kind: "moved",
          item: s.item,
          unit: s.unit,
          fromVehicleId: s.vehicleId,
          toVehicleId: to.vehicleId,
          by: to.by ?? s.by,
        });
        return;
      }
      events.push({
        id: `${s.id}-out-${s.unit}`,
        at: s.at,
        kind: "removed",
        item: s.item,
        unit: s.unit,
        fromVehicleId: s.vehicleId,
        toVehicleId: null,
        by: s.by,
      });
      return;
    }
    events.push({
      id: `${s.id}-in-${s.unit}`,
      at: s.at,
      kind: "installed",
      item: s.item,
      unit: s.unit,
      fromVehicleId: null,
      toVehicleId: s.vehicleId,
      by: s.by,
    });
  });
  // Newest first; at the same moment the later step (an install after its removal) comes first.
  return events.reverse().sort((a, b) => utcMs(b.at) - utcMs(a.at));
}

export type Stint = {
  vehicleId: string;
  /** null: installed before the log starts. */
  from: string | null;
  /** null: still installed. */
  to: string | null;
};

/** The vehicles one unit (IMEI / ICCID) has been in, newest first. */
export function deviceStints(rows: DeviceChangeLogRow[], unit: string): Stint[] {
  const want = unit.trim();
  const stints: Stint[] = [];
  let open: Stint | null = null;
  for (const s of stepsOldestFirst(rows)) {
    if (s.unit !== want) continue;
    if (s.dir === "in") {
      if (open) stints.push({ ...open, to: s.at });
      open = { vehicleId: s.vehicleId, from: s.at, to: null };
    } else if (open && open.vehicleId === s.vehicleId) {
      stints.push({ ...open, to: s.at });
      open = null;
    } else {
      if (open) stints.push({ ...open, to: s.at });
      open = null;
      stints.push({ vehicleId: s.vehicleId, from: null, to: s.at });
    }
  }
  if (open) stints.push(open);
  return stints.reverse();
}

/** A stint's length in ms (an open one runs to `nowMs`); null when its start isn't known. */
export function stintMs(s: Stint, nowMs: number): number | null {
  if (!s.from) return null;
  return Math.max(0, (s.to ? utcMs(s.to) : nowMs) - utcMs(s.from));
}

/** The day (yyyy-MM-dd) a UTC time falls on in the zone. */
export function localDay(utc: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(utcMs(utc)),
  );
}

/**
 * The search text as a whole IMEI (15 digits) or ICCID (18–22 digits, maybe ending in F), for the
 * API's exact-match `imei` filter; null for anything else (a plate, a user, part of a number), which
 * is matched in the browser instead.
 */
export function unitSearch(text: string): string | null {
  const v = text.trim();
  return /^(\d{15}|\d{18,22}[fF]?)$/.test(v) ? v : null;
}

export type LogFilters = {
  text: string;
  vehicleId: string;
  item: "" | LogItem;
  kind: "" | LogKind;
  /** yyyy-MM-dd, in the company's zone; "" = open. */
  from: string;
  to: string;
};

export const EMPTY_FILTERS: LogFilters = { text: "", vehicleId: "", item: "", kind: "", from: "", to: "" };

/** Events matching the filters. `text` matches the IMEI/ICCID, either vehicle's label or the user. */
export function filterEvents(
  events: DeviceEvent[],
  f: LogFilters,
  ctx: { timeZone: string; vehicleLabel: (id: string) => string; userName: (id: string) => string },
): DeviceEvent[] {
  const q = f.text.trim().toLowerCase();
  return events.filter((e) => {
    if (f.item && e.item !== f.item) return false;
    if (f.kind && e.kind !== f.kind) return false;
    if (f.vehicleId && e.fromVehicleId !== f.vehicleId && e.toVehicleId !== f.vehicleId) return false;
    if (f.from || f.to) {
      const day = localDay(e.at, ctx.timeZone);
      if (f.from && day < f.from) return false;
      if (f.to && day > f.to) return false;
    }
    if (!q) return true;
    const hay = [
      e.unit,
      e.fromVehicleId ? ctx.vehicleLabel(e.fromVehicleId) : "",
      e.toVehicleId ? ctx.vehicleLabel(e.toVehicleId) : "",
      e.by ? ctx.userName(e.by) : "",
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

/** The KPI figures: moves this month (company zone), installs, removals, units that moved. */
export function logSummary(events: DeviceEvent[], timeZone: string, nowMs: number) {
  const month = localDay(new Date(nowMs).toISOString(), timeZone).slice(0, 7);
  return {
    movesThisMonth: events.filter((e) => e.kind === "moved" && localDay(e.at, timeZone).startsWith(month)).length,
    installs: events.filter((e) => e.kind === "installed").length,
    removals: events.filter((e) => e.kind === "removed").length,
    unitsMoved: new Set(events.filter((e) => e.kind === "moved").map((e) => `${e.item}:${e.unit}`)).size,
  };
}

/** Rows for the Excel export (header first). */
export function deviceLogSheet(
  events: DeviceEvent[],
  l: {
    header: string[];
    time: (utc: string) => string;
    kind: (k: LogKind) => string;
    item: (i: LogItem) => string;
    vehicle: (id: string) => string;
    /** null: a system change. */
    user: (id: string | null) => string;
  },
): Array<Array<string>> {
  return [
    l.header,
    ...events.map((e) => [
      l.time(e.at),
      l.kind(e.kind),
      l.item(e.item),
      e.unit,
      e.fromVehicleId ? l.vehicle(e.fromVehicleId) : "",
      e.toVehicleId ? l.vehicle(e.toVehicleId) : "",
      l.user(e.by),
    ]),
  ];
}

/** Saved filters (localStorage, per user): anything malformed falls back to no filter. */
export function parseFilters(raw: string | null): LogFilters {
  try {
    const v: unknown = raw ? JSON.parse(raw) : null;
    if (!v || typeof v !== "object") return EMPTY_FILTERS;
    const o = v as Record<string, unknown>;
    const str = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
    const day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(str(k)) ? str(k) : "");
    return {
      text: str("text"),
      vehicleId: str("vehicleId"),
      item: str("item") === "device" || str("item") === "sim" ? (str("item") as LogItem) : "",
      kind: ["moved", "installed", "removed"].includes(str("kind")) ? (str("kind") as LogKind) : "",
      from: day("from"),
      to: day("to"),
    };
  } catch {
    return EMPTY_FILTERS;
  }
}
