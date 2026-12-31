"use client";

import { ChevronDown, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { PANEL } from "@/components/masters/data-table";
import { PageHeader } from "@/components/masters/page-header";
import { VehicleSensorsTab } from "@/components/masters/vehicle-sensors-tab";
import { Alert } from "@/components/ui/alert";
import { SENSORS, type SensorsResult, type VehicleSensor } from "@/lib/graphql/vehicle-management";
import { cn } from "@/lib/utils";
import { useErrorText, useVmLookups, useVmQuery } from "@/lib/vehicle-management/use-vm";

/**
 * Sensors: every vehicle with all the sensors its tracker has (found automatically, official
 * names) and their newest readings, plus its EYE sensors. The same read-only view as the vehicle's
 * Sensors tab; a vehicle's sensors load only when it's opened, so the page stays light.
 */
export function TempSensorsScreen() {
  const t = useTranslations("masters.vm.tempSensors");
  const lookups = useVmLookups();
  const sensors = useVmQuery<SensorsResult>("sensors", SENSORS);
  const errorText = useErrorText();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());

  // Limits saved on a vehicle earlier still mark a temperature reading as low or high.
  const savedByVehicle = useMemo(() => {
    const map = new Map<string, VehicleSensor[]>();
    for (const s of sensors.data?.vehicleSensors.data ?? []) map.set(s.vehicleId, [...(map.get(s.vehicleId) ?? []), s]);
    return map;
  }, [sensors.data]);

  const q = query.trim().toLowerCase();
  const vehicles = lookups.vehicles.filter((v) => `${v.plateNo} ${v.vehicleName ?? ""}`.toLowerCase().includes(q));

  const toggle = (id: string, isOpen: boolean) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (isOpen) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <div className="grid gap-6">
      <PageHeader title={t("title")} description={t("description")} />
      {sensors.error ? <Alert tone="error">{errorText(sensors.error)}</Alert> : null}
      <div className={cn(PANEL, "flex flex-wrap items-center gap-3 p-3")}>
        <div className="relative w-full sm:w-80">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search")}
            aria-label={t("search")}
            className="h-11 w-full rounded-xl border border-border/80 bg-surface ps-10 pe-3 text-sm text-foreground shadow-2xs placeholder:text-muted-foreground/70 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none"
          />
        </div>
        <span className="text-xs text-muted-foreground">{t("openHint")}</span>
      </div>
      {lookups.isPending ? (
        <p className="text-[13px] text-muted-foreground">{t("loading")}</p>
      ) : vehicles.length === 0 ? (
        <p className="rounded-2xl border border-border/70 bg-surface p-6 text-center text-[13px] text-muted-foreground shadow-sm">
          {t("noVehicles")}
        </p>
      ) : (
        <div className="grid gap-3">
          {vehicles.map((v) => {
            const isOpen = open.has(v.id);
            return (
              <details
                key={v.id}
                open={isOpen}
                onToggle={(e) => toggle(v.id, e.currentTarget.open)}
                className="group rounded-2xl border border-border/70 bg-surface shadow-sm [&_summary::-webkit-details-marker]:hidden"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none">
                  <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                    <ChevronDown
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                      aria-hidden
                    />
                    <span className="truncate" dir="ltr">
                      {v.plateNo}
                    </span>
                    {v.vehicleName ? (
                      <span className="truncate font-normal text-muted-foreground">{v.vehicleName}</span>
                    ) : null}
                  </span>
                </summary>
                {isOpen ? (
                  <div className="border-t border-border/50 p-4">
                    <VehicleSensorsTab vehicleId={v.id} saved={savedByVehicle.get(v.id) ?? []} />
                  </div>
                ) : null}
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
