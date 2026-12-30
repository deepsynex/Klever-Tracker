"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowRight, Cpu, Download, LogIn, LogOut, Repeat, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { PANEL, Pager } from "@/components/masters/data-table";
import { downloadSheet } from "@/components/masters/excel";
import { KpiCards, PageHeader, StatusBadge } from "@/components/masters/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatInCompanyTz, useCompanyTimeZone } from "@/lib/company-time";
import { ApiRequestError, gqlRequestPartial } from "@/lib/graphql/client";
import {
  DEVICE_LOG_PROBE,
  deviceChangeLogsQuery,
  deviceLogFilterTypes,
  type DeviceChangeLogRow,
  type DeviceChangeLogsResult,
  type DeviceLogProbeResult,
} from "@/lib/graphql/device-log";
import { useMe } from "@/lib/permissions";
import { dayRange } from "@/lib/telemetry/eye-sensors";
import { cn } from "@/lib/utils";
import {
  deviceLogSheet,
  deviceStints,
  EMPTY_FILTERS,
  filterEvents,
  logSummary,
  parseFilters,
  stintMs,
  toEvents,
  unitSearch,
  type LogFilters,
  type LogKind,
} from "@/lib/vehicle-management/device-log";
import { useErrorText, useVmLookups } from "@/lib/vehicle-management/use-vm";

/**
 * The API filters by IMEI / ICCID and date (DL2); everything else (vehicle, type, event, partial text)
 * is filtered here over the newest rows. The vehicle filter stays here on purpose: filtering by vehicle
 * on the server would drop the other half of a move (the install on B when filtering A).
 */
const MAX_ROWS = 2000;
const API_PAGE = 250;

async function loadNewest(
  query: string,
  vars: Record<string, string>,
): Promise<{ rows: DeviceChangeLogRow[]; users: Map<string, string>; total: number }> {
  const rows: DeviceChangeLogRow[] = [];
  const users = new Map<string, string>();
  let total = 0;
  for (let page = 1; rows.length < MAX_ROWS; page++) {
    const res = await gqlRequestPartial<DeviceChangeLogsResult>(query, { ...vars, first: API_PAGE, page });
    rows.push(...res.deviceChangeLogs.data);
    for (const u of res.users?.data ?? []) users.set(u.id, u.username || u.name);
    total = res.deviceChangeLogs.paginatorInfo.total;
    if (page >= res.deviceChangeLogs.paginatorInfo.lastPage) break;
  }
  return { rows, users, total };
}

const KIND_TONE: Record<LogKind, "info" | "ok" | "muted"> = { moved: "info", installed: "ok", removed: "muted" };
const KIND_ICON: Record<LogKind, typeof Repeat> = { moved: Repeat, installed: LogIn, removed: LogOut };

/** Filters are remembered per user in this browser (no query strings in the URL). */
const filtersKey = (userId: string) => `kt.deviceLog.filters.${userId}`;

/**
 * Device rotation log: GPS devices (IMEI) and SIMs (ICCID) installed in, removed from and moved
 * between the company's vehicles, newest first. The backend writes the log; this page only reads it.
 * Searching one IMEI or ICCID also shows the vehicles it has been in (its stints).
 */
export function DeviceLogScreen() {
  const t = useTranslations("masters.am.deviceLog");
  const errorText = useErrorText();
  const zone = useCompanyTimeZone();
  const lookups = useVmLookups();
  const me = useMe();
  const userId = me.data?.id ?? "";

  const [filters, setFilters] = useState<LogFilters>(EMPTY_FILTERS);
  const [loadedFor, setLoadedFor] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);

  // Restore this user's filters once we know who they are; save every change after that.
  if (userId && loadedFor !== userId) {
    setLoadedFor(userId);
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(filtersKey(userId));
    } catch {
      // Storage blocked: start without filters.
    }
    setFilters(parseFilters(saved));
  }
  useEffect(() => {
    if (!loadedFor) return;
    try {
      window.localStorage.setItem(filtersKey(loadedFor), JSON.stringify(filters));
    } catch {
      // Storage blocked: filters just aren't remembered.
    }
  }, [filters, loadedFor]);

  const set = (patch: Partial<LogFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  };

  // Which filters this backend's log query has (checked once per visit).
  const probe = useQuery({
    queryKey: ["vm", "device-log", "probe"],
    queryFn: () => gqlRequestPartial<DeviceLogProbeResult>(DEVICE_LOG_PROBE),
    staleTime: Infinity,
    retry: false,
  });
  const argTypes = useMemo(() => deviceLogFilterTypes(probe.data), [probe.data]);
  const serverVars = useMemo(() => {
    const v: Record<string, string> = {};
    const unit = unitSearch(filters.text);
    if (unit && argTypes.imei) v.imei = unit;
    if (filters.from && argTypes.from) v.from = dayRange(filters.from, zone).from;
    if (filters.to && argTypes.to) v.to = dayRange(filters.to, zone).to;
    return v;
  }, [argTypes, filters.text, filters.from, filters.to, zone]);
  const logQuery = useMemo(() => deviceChangeLogsQuery(argTypes), [argTypes]);

  const query = useQuery({
    queryKey: ["vm", "device-log", lookups.companyId, logQuery, serverVars],
    queryFn: () => loadNewest(logQuery, serverVars),
    // Wait for the probe; if it fails, read without server filters.
    enabled: !probe.isPending,
    placeholderData: keepPreviousData,
  });

  const vehicleLabel = (id: string) => lookups.vehicleLabel(id) || `#${id}`;
  /** null: a change the system made, not a user. */
  const userName = (id: string | null) => (id ? (query.data?.users.get(id) ?? `#${id}`) : t("system"));
  const time = (utc: string) => formatInCompanyTz(utc, zone, "dd-MM-yyyy HH:mm");

  // The API already scopes the rows to the vehicles this user may see (DL3).
  const rows = useMemo(() => query.data?.rows ?? [], [query.data]);
  const events = useMemo(() => toEvents(rows), [rows]);
  const shown = filterEvents(events, filters, { timeZone: zone, vehicleLabel, userName });
  const summary = logSummary(events, zone, query.dataUpdatedAt || 0);
  const pageCount = Math.max(1, Math.ceil(shown.length / pageSize));
  const current = shown.slice(page * pageSize, page * pageSize + pageSize);

  // One IMEI / ICCID searched in full: show the vehicles it has been in.
  const unit = filters.text.trim();
  const stints = unit && events.some((e) => e.unit === unit) ? deviceStints(rows, unit) : [];

  const forbidden = query.error instanceof ApiRequestError && query.error.error.kind === "forbidden";
  const kindLabel = (k: LogKind) => t(`kind.${k}`);
  const exportSheet = () =>
    downloadSheet(
      deviceLogSheet(shown, {
        header: [
          t("cols.time"),
          t("cols.event"),
          t("cols.type"),
          t("cols.unit"),
          t("cols.from"),
          t("cols.to"),
          t("cols.by"),
        ],
        time,
        kind: kindLabel,
        item: (i) => t(`item.${i}`),
        vehicle: vehicleLabel,
        user: userName,
      }),
      "device-log.xlsx",
    );
  const duration = (ms: number | null) => {
    if (ms === null) return "–";
    const days = Math.floor(ms / 86_400_000);
    const hours = Math.floor((ms % 86_400_000) / 3_600_000);
    return days ? t("duration.days", { days, hours }) : t("duration.hours", { hours });
  };
  const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS);

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button variant="secondary" onClick={() => void exportSheet()} disabled={!shown.length}>
            <Download aria-hidden />
            {t("export")}
          </Button>
        }
      />

      <KpiCards
        loading={query.isPending}
        items={[
          {
            key: "moves",
            label: t("kpi.movesThisMonth"),
            value: summary.movesThisMonth,
            icon: <Repeat />,
            tone: "primary",
          },
          { key: "installs", label: t("kpi.installs"), value: summary.installs, icon: <LogIn />, tone: "ok" },
          { key: "removals", label: t("kpi.removals"), value: summary.removals, icon: <LogOut />, tone: "muted" },
          { key: "units", label: t("kpi.unitsMoved"), value: summary.unitsMoved, icon: <Cpu />, tone: "warn" },
        ]}
      />

      <div className={cn(PANEL, "grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-6")}>
        <div className="relative sm:col-span-2">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            className="ps-10"
            value={filters.text}
            onChange={(e) => set({ text: e.target.value })}
            placeholder={t("search")}
            aria-label={t("search")}
          />
        </div>
        <Select
          aria-label={t("filters.vehicle")}
          value={filters.vehicleId}
          onChange={(e) => set({ vehicleId: e.target.value })}
        >
          <option value="">{t("filters.allVehicles")}</option>
          {lookups.vehicles.map((v) => (
            <option key={v.id} value={v.id}>
              {lookups.vehicleLabel(v.id)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("filters.type")}
          value={filters.item}
          onChange={(e) => set({ item: e.target.value as LogFilters["item"] })}
        >
          <option value="">{t("filters.allTypes")}</option>
          <option value="device">{t("item.device")}</option>
          <option value="sim">{t("item.sim")}</option>
        </Select>
        <Select
          aria-label={t("filters.event")}
          value={filters.kind}
          onChange={(e) => set({ kind: e.target.value as LogFilters["kind"] })}
        >
          <option value="">{t("filters.allEvents")}</option>
          {(["moved", "installed", "removed"] as const).map((k) => (
            <option key={k} value={k}>
              {kindLabel(k)}
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-2">
          <Input
            type="date"
            aria-label={t("filters.from")}
            value={filters.from}
            max={filters.to || undefined}
            onChange={(e) => set({ from: e.target.value })}
          />
          <Input
            type="date"
            aria-label={t("filters.to")}
            value={filters.to}
            min={filters.from || undefined}
            onChange={(e) => set({ to: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 lg:col-span-6">
          <span className="text-sm font-medium text-muted-foreground">
            {t("total", { n: shown.length })}
            {query.data && query.data.total > MAX_ROWS ? ` · ${t("newestOnly", { n: MAX_ROWS })}` : ""}
          </span>
          {filtered ? (
            <Button variant="ghost" size="sm" onClick={() => set(EMPTY_FILTERS)}>
              <X aria-hidden />
              {t("clear")}
            </Button>
          ) : null}
        </div>
      </div>

      {stints.length ? (
        <section className={cn(PANEL, "grid gap-2 p-4")} aria-label={t("stints.title", { unit })}>
          <h2 className="text-sm font-semibold">{t("stints.title", { unit })}</h2>
          <ol className="grid gap-1.5">
            {stints.map((s, i) => (
              <li
                key={`${s.vehicleId}-${s.from ?? "start"}-${i}`}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 rounded-lg bg-surface-2/60 px-3 py-2 text-sm sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.6fr)_auto]"
              >
                <span className="truncate font-medium">{vehicleLabel(s.vehicleId)}</span>
                <span
                  className="col-start-1 row-start-2 text-xs text-muted-foreground sm:col-start-2 sm:row-start-1 sm:text-sm"
                  dir="ltr"
                >
                  {s.from ? time(s.from) : t("stints.beforeLog")} → {s.to ? time(s.to) : t("stints.now")}
                </span>
                <span className="col-start-2 row-span-2 row-start-1 self-center text-xs text-muted-foreground sm:col-start-3 sm:row-span-1">
                  {s.to ? duration(stintMs(s, 0)) : <StatusBadge tone="ok">{t("stints.installed")}</StatusBadge>}
                </span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {forbidden ? (
        <Alert tone="info">{t("noAccess")}</Alert>
      ) : query.error ? (
        <Alert tone="error">{errorText(query.error)}</Alert>
      ) : query.isPending ? (
        <div className={cn(PANEL, "h-40 animate-pulse")} />
      ) : !shown.length ? (
        <div className={cn(PANEL, "p-8 text-center text-sm text-muted-foreground")}>
          {events.length ? t("noMatch") : t("empty")}
        </div>
      ) : (
        <div className={cn(PANEL, "min-w-0 overflow-hidden")}>
          <ul className="divide-y divide-border/60">
            {current.map((e) => {
              const Icon = KIND_ICON[e.kind];
              return (
                <li
                  key={e.id}
                  className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.6fr)_auto]"
                >
                  <span className="mt-0.5 flex size-8 items-center justify-center rounded-lg bg-surface-2 text-muted-foreground [&_svg]:size-4">
                    <Icon aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={KIND_TONE[e.kind]}>{kindLabel(e.kind)}</StatusBadge>
                      <span className="text-xs text-muted-foreground">{t(`item.${e.item}`)}</span>
                    </div>
                    <p className="mt-1 truncate font-mono text-sm" dir="ltr">
                      {e.unit}
                    </p>
                  </div>
                  <div className="col-start-2 flex min-w-0 flex-wrap items-center gap-1.5 text-sm md:col-start-3 md:row-start-1">
                    {e.fromVehicleId ? <span className="truncate">{vehicleLabel(e.fromVehicleId)}</span> : null}
                    {e.fromVehicleId && e.toVehicleId ? (
                      <ArrowRight
                        className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                        aria-label={t("to")}
                      />
                    ) : null}
                    {e.toVehicleId ? <span className="truncate font-medium">{vehicleLabel(e.toVehicleId)}</span> : null}
                  </div>
                  <div className="col-start-2 text-xs text-muted-foreground md:col-start-4 md:row-start-1 md:text-end">
                    <p dir="ltr">{time(e.at)}</p>
                    <p>{t("by", { name: userName(e.by) })}</p>
                  </div>
                </li>
              );
            })}
          </ul>
          <Pager
            page={Math.min(page, pageCount - 1)}
            pageCount={pageCount}
            pageSize={pageSize}
            onPage={setPage}
            onPageSize={(size) => {
              setPageSize(size);
              setPage(0);
            }}
          />
        </div>
      )}
    </div>
  );
}
