"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, History } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { StatusBadge } from "@/components/masters/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatInCompanyTz, useCompanyTimeZone } from "@/lib/company-time";
import { ApiRequestError, gqlRequest } from "@/lib/graphql/client";
import {
  SENSOR_READINGS,
  VEHICLE_EYE_SENSORS,
  type EyeReading,
  type EyeSensor,
  type SensorReadingsResult,
  type VehicleEyeSensorsResult,
} from "@/lib/graphql/eye-sensors";
import { dayRange, eyeStatus, tempBand, todayIn, type EyeStatus } from "@/lib/telemetry/eye-sensors";
import { useErrorText } from "@/lib/vehicle-management/use-vm";

/** Readings per history page (one every ~5 minutes: a day is about 288). */
const PAGE_SIZE = 100;

const TONE: Record<EyeStatus, "ok" | "bad" | "muted" | "warn"> = {
  ok: "ok",
  low: "bad",
  high: "bad",
  notReporting: "muted",
  noReading: "muted",
};

const fixed = (n: number, digits: number) =>
  n.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/**
 * The vehicle's EYE sensors (Bluetooth temperature/humidity tags) from the API: only
 * `ble_temperature_humidity` sensors have readings. Refreshes every minute (they report about every
 * 5). Shared by the Sensors tab, which hides the tracker's own BLE readings when these exist.
 */
export function useEyeSensors(vehicleId: string) {
  return useQuery({
    queryKey: ["vehicle-eye-sensors", vehicleId],
    queryFn: async () =>
      (
        (await gqlRequest<VehicleEyeSensorsResult>(VEHICLE_EYE_SENSORS, { id: vehicleId })).vehicle?.sensors ?? []
      ).filter((s) => s.sensorType === "ble_temperature_humidity"),
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

/** Vehicle details → Sensors → EYE sensors: newest values, status, and each sensor's history. */
export function EyeSensorsSection({ vehicleId }: { vehicleId: string }) {
  const t = useTranslations("masters.vm.vehicles.sensor.eye");
  const errorText = useErrorText();
  const zone = useCompanyTimeZone();
  const q = useEyeSensors(vehicleId);
  const [historyFor, setHistoryFor] = useState<string | null>(null);

  // No permission (live-position → view) or no EYE sensors: the section isn't shown.
  if (q.error instanceof ApiRequestError && q.error.error.kind === "forbidden") return null;
  if (q.isPending) return <div className="h-14 animate-pulse rounded-xl bg-surface-2" />;
  if (q.error) return <Alert tone="error">{errorText(q.error)}</Alert>;
  const sensors = q.data;
  if (!sensors.length) return null;

  // When the data was fetched (every minute): the reference time for "not reporting".
  const now = q.dataUpdatedAt;
  const statuses = sensors.map((s) => eyeStatus(s.latestReading, s, now));
  const working = statuses.filter((x) => x === "ok").length;
  const time = (utc: string) => formatInCompanyTz(utc, zone, "dd-MM-yyyy HH:mm");

  return (
    <details
      open
      className="group rounded-xl border border-border/70 bg-surface [&_summary::-webkit-details-marker]:hidden"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <ChevronDown
            className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden
          />
          {t("title")}
        </span>
        <span className="text-xs text-muted-foreground">{t("count", { working, total: sensors.length })}</span>
      </summary>
      <ul className="divide-y divide-border/50 border-t border-border/50">
        {sensors.map((s, i) => {
          const r = s.latestReading;
          const status = statuses[i];
          const band = r ? tempBand(r.temperatureC, s) : null;
          return (
            <li key={s.id} className="grid gap-2 px-3 py-2.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{s.label || t("unnamed", { id: s.id })}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {limitsText(t, s)}
                    {r ? ` · ${t("readAt", { time: time(r.recordedAt) })}` : ""}
                  </p>
                </div>
                <StatusBadge tone={TONE[status]}>{t(`status.${status}`)}</StatusBadge>
              </div>
              {r ? <ReadingValues t={t} reading={r} band={band} /> : null}
              <div>
                <Button
                  variant="link"
                  size="sm"
                  aria-expanded={historyFor === s.id}
                  onClick={() => setHistoryFor((cur) => (cur === s.id ? null : s.id))}
                >
                  <History aria-hidden />
                  {historyFor === s.id ? t("hideHistory") : t("showHistory")}
                </Button>
              </div>
              {historyFor === s.id ? <SensorHistory sensor={s} /> : null}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

type T = ReturnType<typeof useTranslations<"masters.vm.vehicles.sensor.eye">>;

function limitsText(t: T, s: Pick<EyeSensor, "lowLimit" | "highLimit">): string {
  if (s.lowLimit === null && s.highLimit === null) return t("noLimits");
  return t("limits", {
    low: s.lowLimit === null ? "–" : `${fixed(s.lowLimit, 1)} °C`,
    high: s.highLimit === null ? "–" : `${fixed(s.highLimit, 1)} °C`,
  });
}

/** Temperature (coloured outside its limits), humidity, battery and the tag's flags. */
function ReadingValues({ t, reading: r, band }: { t: T; reading: EyeReading; band: "low" | "high" | null }) {
  const tempClass = band === "high" ? "text-red-600" : band === "low" ? "text-sky-600" : "";
  const items: Array<{ key: string; label: string; value: string; className?: string }> = [
    {
      key: "temp",
      label: t("temperature"),
      value: r.temperatureC === null ? "–" : `${fixed(r.temperatureC, 1)} °C`,
      className: tempClass,
    },
    { key: "hum", label: t("humidity"), value: r.humidityPct === null ? "–" : `${fixed(r.humidityPct, 1)} %` },
    {
      key: "batt",
      label: t("battery"),
      value: r.batteryVoltageMv === null ? "–" : `${fixed(r.batteryVoltageMv / 1000, 2)} V`,
      className: r.lowBattery ? "text-amber-700" : "",
    },
    { key: "move", label: t("movement"), value: r.movement === null ? "–" : r.movement ? t("moving") : t("still") },
  ];
  if (r.magnet !== undefined) {
    items.push({
      key: "mag",
      label: t("magnet"),
      value: r.magnet === null ? "–" : r.magnet ? t("detected") : t("none"),
    });
  }
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-3 lg:grid-cols-5">
      {items.map((it) => (
        <div key={it.key} className="min-w-0">
          <dt className="text-[11px] text-muted-foreground">{it.label}</dt>
          <dd className={`text-sm font-medium ${it.className ?? ""}`} dir="ltr">
            {it.value}
            {it.key === "batt" && r.lowBattery ? <span className="ms-1 text-[11px]">({t("lowBattery")})</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One day of a sensor's readings, newest first, a page at a time. */
function SensorHistory({ sensor }: { sensor: EyeSensor }) {
  const t = useTranslations("masters.vm.vehicles.sensor.eye");
  const errorText = useErrorText();
  const zone = useCompanyTimeZone();
  const [day, setDay] = useState(() => todayIn(zone));
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["sensor-readings", sensor.id, day, zone, page],
    queryFn: async () =>
      (
        await gqlRequest<SensorReadingsResult>(SENSOR_READINGS, {
          vehicleSensorId: sensor.id,
          ...dayRange(day, zone),
          first: PAGE_SIZE,
          page,
        })
      ).sensorReadings,
    enabled: /^\d{4}-\d{2}-\d{2}$/.test(day),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const rows = q.data?.data ?? [];
  const info = q.data?.paginatorInfo;

  return (
    <div className="grid gap-2 rounded-lg border border-border/60 bg-surface-2/40 p-2.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label className="grid gap-1 text-[11px] text-muted-foreground">
          {t("day")}
          <Input
            type="date"
            className="h-8 w-auto"
            value={day}
            max={todayIn(zone)}
            onChange={(e) => {
              setDay(e.target.value);
              setPage(1);
            }}
          />
        </label>
        {info ? <span className="text-xs text-muted-foreground">{t("total", { n: info.total })}</span> : null}
      </div>
      {q.isPending ? (
        <div className="h-16 animate-pulse rounded-lg bg-surface-2" />
      ) : q.error ? (
        <Alert tone="error">{errorText(q.error)}</Alert>
      ) : !rows.length ? (
        <p className="py-2 text-[13px] text-muted-foreground">{t("noHistory")}</p>
      ) : (
        <ul className="divide-y divide-border/40 text-sm">
          {rows.map((r) => {
            const band = tempBand(r.temperatureC, sensor);
            return (
              <li
                key={r.recordedAt}
                className="grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-0.5 py-1.5 sm:grid-cols-[8rem_repeat(4,minmax(0,1fr))]"
              >
                <span className="text-xs text-muted-foreground" dir="ltr">
                  {formatInCompanyTz(r.recordedAt, zone, "HH:mm:ss")}
                </span>
                <span
                  className={`font-medium ${band === "high" ? "text-red-600" : band === "low" ? "text-sky-600" : ""}`}
                  dir="ltr"
                >
                  {r.temperatureC === null ? "–" : `${fixed(r.temperatureC, 1)} °C`}
                </span>
                <span className="col-start-2 sm:col-start-auto" dir="ltr">
                  {r.humidityPct === null ? "–" : `${fixed(r.humidityPct, 1)} %`}
                </span>
                <span className={`col-start-2 sm:col-start-auto ${r.lowBattery ? "text-amber-700" : ""}`} dir="ltr">
                  {r.batteryVoltageMv === null ? "–" : `${fixed(r.batteryVoltageMv / 1000, 2)} V`}
                </span>
                <span className="col-start-2 text-xs text-muted-foreground sm:col-start-auto">
                  {r.movement === null ? "" : r.movement ? t("moving") : t("still")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {info && info.lastPage > 1 ? (
        <div className="flex items-center justify-end gap-2 text-xs">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t("newer")}
          </Button>
          <span className="text-muted-foreground">{t("page", { page, last: info.lastPage })}</span>
          <Button variant="secondary" size="sm" disabled={!info.hasMorePages} onClick={() => setPage((p) => p + 1)}>
            {t("older")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
