"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Radio } from "lucide-react";
import { useTranslations } from "next-intl";
import { StatusBadge } from "@/components/masters/page-header";
import { EyeSensorsSection, useEyeSensors } from "@/components/masters/eye-sensors-section";
import { Alert } from "@/components/ui/alert";
import { formatInCompanyTz, useCompanyTimeZone } from "@/lib/company-time";
import { gqlRequest } from "@/lib/graphql/client";
import { GET_LATEST_POSITIONS_WITH_READINGS, type LatestPositionsWithReadingsResult } from "@/lib/graphql/operations";
import type { VehicleSensor } from "@/lib/graphql/vehicle-management";
import {
  apiSensorType,
  detectSensors,
  sensorStatus,
  type DetectedKind,
  type DetectedSensor,
  type SensorStatus,
} from "@/lib/telemetry/sensor-detect";
import { useErrorText } from "@/lib/vehicle-management/use-vm";

/** Records read to find the sensors: the tracker also sends beacon-only records every minute. */
const RECORDS = 40;

const TONE: Record<SensorStatus, "ok" | "bad" | "muted"> = { ok: "ok", low: "bad", high: "bad", stale: "muted" };

/** The accordion's sections, in order; the first one with sensors starts open. */
const GROUPS: Array<{ key: "builtIn" | "io" | "plugIn"; kinds: DetectedKind[] }> = [
  { key: "builtIn", kinds: ["built_in"] },
  { key: "io", kinds: ["digital_input", "analog_input", "digital_output"] },
  { key: "plugIn", kinds: ["ble_temperature_humidity", "temperature"] },
];

const fixed = (n: number, digits: number) =>
  n.toLocaleString("en", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/**
 * Vehicle details → Sensors: the sensors the vehicle's tracker has, found automatically from its
 * newest records and shown by their official (Teltonika) names, with the newest reading and whether
 * each is working. Read-only: sensors aren't added or edited here. Temperature limits saved for the
 * vehicle earlier still mark a reading as below or above its limit.
 */
export function VehicleSensorsTab({ vehicleId, saved }: { vehicleId: string; saved: VehicleSensor[] }) {
  const t = useTranslations("masters.vm.vehicles.sensor");
  const tt = useTranslations("masters.vm.vehicles.sensorTypes");
  const zone = useCompanyTimeZone();
  const errorText = useErrorText();
  const q = useQuery({
    queryKey: ["vehicle-tracker-sensors", vehicleId],
    queryFn: async () =>
      (
        await gqlRequest<LatestPositionsWithReadingsResult>(GET_LATEST_POSITIONS_WITH_READINGS, {
          vehicleId,
          first: RECORDS,
        })
      ).positionHistory.data,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  const records = q.data ?? [];
  const eye = useEyeSensors(vehicleId);
  // EYE tags come from the API with their own names and limits; don't list the tracker's copy too.
  const hasEye = (eye.data?.length ?? 0) > 0;
  const detected = detectSensors(records).filter((s) => !(hasEye && s.kind === "ble_temperature_humidity"));
  const lastReport = records.reduce<string | null>((m, r) => (!m || r.recordedAt > m ? r.recordedAt : m), null);
  const nowUtc = new Date().toISOString().slice(0, 19).replace("T", " ");
  const time = (utc: string) => formatInCompanyTz(utc, zone, "dd-MM-yyyy HH:mm");

  const firstGroup = GROUPS.find((g) => detected.some((s) => g.kinds.includes(s.kind)))?.key;
  const limitsFor = (s: DetectedSensor) => {
    const row = saved.find((x) => x.sensorType === apiSensorType(s.kind) && x.ioIndex === s.ioIndex);
    return row ? { lowLimit: row.lowLimit ?? null, highLimit: row.highLimit ?? null } : null;
  };
  const reading = (s: DetectedSensor): string => {
    const v = s.value;
    if (typeof v === "boolean") return v ? t("on") : t("off");
    switch (s.unit) {
      case "volt":
        return `${fixed(v, 2)} V`;
      case "celsius":
        return `${fixed(v, 1)} °C${s.humidity !== null ? ` · ${fixed(s.humidity, 1)} %` : ""}`;
      case "percent":
        return `${fixed(v, 0)} %`;
      case "milliamp":
        return `${fixed(v, 0)} mA`;
      case "km":
        return `${fixed(v, 1)} km`;
      case "kmh":
        return `${fixed(v, 0)} km/h`;
      case "g":
        return `${fixed(v, 2)} g`;
      case "signal":
        return t("signal", { n: v });
      case "gnss":
        return v === 1 ? t("gnss.fix") : v === 2 ? t("gnss.noFix") : t("gnss.other", { n: v });
      case "hours":
        return `${fixed(v, 1)} h`;
      case "score":
        return fixed(v, 2);
      case "dop":
        return fixed(v, 1);
      default:
        return String(v);
    }
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t("detectedTitle")}</h3>
        {lastReport ? (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Radio className="size-3.5" aria-hidden />
            {t("lastReport", { time: time(lastReport) })}
          </span>
        ) : null}
      </div>
      <p className="text-[13px] text-muted-foreground">{t("autoNote")}</p>
      <EyeSensorsSection vehicleId={vehicleId} />

      {q.isPending ? (
        <div className="h-24 animate-pulse rounded-xl bg-surface-2" />
      ) : q.error ? (
        <Alert tone="error">{errorText(q.error)}</Alert>
      ) : !detected.length ? (
        <Alert tone="info">{t("noData")}</Alert>
      ) : (
        <div className="grid gap-2">
          {GROUPS.map((g) => {
            const items = detected.filter((s) => g.kinds.includes(s.kind));
            if (!items.length) return null;
            const statuses = items.map((s) => sensorStatus(s, limitsFor(s), nowUtc));
            const working = statuses.filter((x) => x === "ok").length;
            return (
              <details
                key={g.key}
                open={g.key === firstGroup}
                className="group rounded-xl border border-border/70 bg-surface [&_summary::-webkit-details-marker]:hidden"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <ChevronDown
                      className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                    {t(`groups.${g.key}`)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("groupCount", { working, total: items.length })}
                  </span>
                </summary>
                <ul className="divide-y divide-border/50 border-t border-border/50">
                  {items.map((s, k) => {
                    const status = statuses[k];
                    return (
                      <li
                        key={s.code}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{t(`names.${s.code}`)}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {tt(s.kind)} · <span dir="ltr">IO {s.ioIndex}</span>
                          </p>
                        </div>
                        <p
                          className="col-start-1 row-start-2 text-sm break-words sm:col-start-2 sm:row-start-1"
                          dir="ltr"
                          title={t("readAt", { time: time(s.recordedAt) })}
                        >
                          {reading(s)}
                        </p>
                        <div className="col-start-2 row-span-2 row-start-1 justify-self-end sm:col-start-3 sm:row-span-1">
                          <StatusBadge tone={TONE[status]}>{t(`status.${status}`)}</StatusBadge>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
