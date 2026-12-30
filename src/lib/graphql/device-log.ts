/**
 * Device change log (append-only `DeviceChangeLog`): GPS devices and SIMs installed in, removed from
 * or moved between vehicles. The backend writes every row itself (DL1); the app only reads them.
 * Needs vehicles → view (DL3); users with restricted vehicle access only get their vehicles' rows.
 *
 * The query's filters (DL2: `imei`, `vehicleId`, `deviceId`, `simId`, `from`, `to`) are found with a
 * schema probe, so the page keeps working against a backend that doesn't have them yet. Their types
 * come from the probe too, so the variables are declared exactly as the API declares them.
 */

export type DeviceChangeLogRow = {
  id: string;
  vehicleId: string;
  fieldChanged: string;
  oldValue: string | null;
  newValue: string | null;
  /** User id; null for a system change. */
  changedBy: string | null;
  /** UTC without a zone. */
  changedAt: string;
};

/** The arguments `deviceChangeLogs` takes, with their GraphQL types. */
export const DEVICE_LOG_PROBE = /* GraphQL */ `
  query DeviceLogProbe {
    q: __type(name: "Query") {
      fields {
        name
        args {
          name
          type {
            kind
            name
            ofType {
              kind
              name
              ofType {
                kind
                name
              }
            }
          }
        }
      }
    }
  }
`;

type TypeRef = { kind: string; name: string | null; ofType?: TypeRef | null };
export type DeviceLogProbeResult = {
  q: { fields: Array<{ name: string; args: Array<{ name: string; type: TypeRef }> }> } | null;
};

/** A type reference as GraphQL writes it: `String`, `ID!`, `[ID!]`. */
export function typeRefString(t: TypeRef | null | undefined): string {
  if (!t) return "String";
  if (t.kind === "NON_NULL") return `${typeRefString(t.ofType)}!`;
  if (t.kind === "LIST") return `[${typeRefString(t.ofType)}]`;
  return t.name ?? "String";
}

/** The server-side filters the app uses. */
export const LOG_FILTER_ARGS = ["imei", "from", "to"] as const;
export type LogFilterArg = (typeof LOG_FILTER_ARGS)[number];

/** The filters this backend's `deviceChangeLogs` has, with their declared types. */
export function deviceLogFilterTypes(
  probe: DeviceLogProbeResult | null | undefined,
): Partial<Record<LogFilterArg, string>> {
  const field = probe?.q?.fields.find((f) => f.name === "deviceChangeLogs");
  const out: Partial<Record<LogFilterArg, string>> = {};
  for (const a of field?.args ?? []) {
    if ((LOG_FILTER_ARGS as readonly string[]).includes(a.name)) {
      // Optional filters: always declare them nullable, so they can be left out.
      out[a.name as LogFilterArg] = typeRefString(a.type).replace(/!$/, "");
    }
  }
  return out;
}

/** The log query, declaring only the filters in `types` (from `deviceLogFilterTypes`). */
export function deviceChangeLogsQuery(types: Partial<Record<LogFilterArg, string>>): string {
  const names = LOG_FILTER_ARGS.filter((n) => types[n]);
  const decl = names.map((n) => `, $${n}: ${types[n]}`).join("");
  const pass = names.map((n) => `, ${n}: $${n}`).join("");
  return /* GraphQL */ `
  query DeviceChangeLogs($first: Int!, $page: Int${decl}) {
    deviceChangeLogs(first: $first, page: $page${pass}) {
      data {
        id
        vehicleId
        fieldChanged
        oldValue
        newValue
        changedBy
        changedAt
      }
      paginatorInfo {
        total
        lastPage
      }
    }
    users(first: 500) {
      data {
        id
        name
        username
      }
    }
  }
`;
}

export type DeviceChangeLogsResult = {
  deviceChangeLogs: { data: DeviceChangeLogRow[]; paginatorInfo: { total: number; lastPage: number } };
  users: { data: Array<{ id: string; name: string; username: string | null }> } | null;
};
