"use client";

import { ArrowRight, ClipboardCheck, FileBarChart, PackagePlus, Repeat } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ComponentType } from "react";
import { PageHeader } from "@/components/masters/page-header";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useRouter } from "@/i18n/navigation";
import { writeInspectVehicle } from "@/lib/tyres/inspect-selection";
import { writeReportVehicle } from "@/lib/tyres/report-selection";
import { useCustomers, useCustomerVehicles } from "@/lib/tyres/use-tyres";
import { writeVehicleHandoff } from "@/lib/tyres/vehicle-handoff";
import { normalizePlate } from "@/lib/vehicle-management/validation";
import { useErrorText, useVmLookups } from "@/lib/vehicle-management/use-vm";

type ActionKey = "fit" | "inspect" | "rotate" | "report";

/**
 * Tyres home (the workbook's Home sheet, "Fleet Inspection Data Entry and Report"): pick a customer
 * and vehicle once, then Add New Test Data (fit tyres), Add Tyre Inspection, Add Tyre Rotation or
 * the Report, each opening the app's own screen with that vehicle.
 */
export function TyresHomeScreen() {
  const t = useTranslations("masters.tyres.home");
  const tc = useTranslations("masters.common");
  const router = useRouter();
  const lookups = useVmLookups();
  const errorText = useErrorText();
  const customers = useCustomers();
  const vehicles = useCustomerVehicles();
  const [customerId, setCustomerId] = useState("");
  const [search, setSearch] = useState("");
  const [vehicleId, setVehicleId] = useState("");

  const allVehicles = (vehicles.data?.vehicles?.data ?? [])
    .filter((v) => lookups.inScope(v.companyId))
    .sort((a, b) => a.plateNo.localeCompare(b.plateNo));
  const customerList = [...(customers.data?.customers?.data ?? [])]
    .filter((c) => lookups.inScope(c.companyId))
    .sort((a, b) => a.name.localeCompare(b.name));
  const customerName = (id: string | null) => customerList.find((c) => c.id === id)?.name ?? "—";
  const needle = normalizePlate(search);
  const vehicleList = allVehicles.filter(
    (v) => (!customerId || v.customerId === customerId) && (!needle || normalizePlate(v.plateNo).includes(needle)),
  );
  const vehicle = allVehicles.find((v) => v.id === vehicleId) ?? null;
  const loading = vehicles.isPending || customers.isPending;
  const error = vehicles.error ?? customers.error;

  const canAdd = lookups.allow("tyres", "add");
  const canEdit = lookups.allow("tyres", "edit");
  const actions: Array<{
    key: ActionKey;
    icon: ComponentType<{ className?: string }>;
    allowed: boolean;
    /** Why it can't run for the picked vehicle (a translation key), if it can't. */
    blocked: string | null;
    go: () => void;
  }> = [
    {
      key: "fit",
      icon: PackagePlus,
      allowed: canEdit,
      blocked: null,
      go: () => {
        if (vehicle) writeVehicleHandoff({ vehicleId: vehicle.id, open: "edit" });
        router.push("/customer-vehicles");
      },
    },
    {
      key: "inspect",
      icon: ClipboardCheck,
      allowed: canAdd,
      blocked: vehicle && !vehicle.axleConfigurationId ? "noAxles" : null,
      go: () => {
        if (vehicle) writeInspectVehicle(vehicle.id);
        router.push("/tyre-inspections");
      },
    },
    {
      key: "rotate",
      icon: Repeat,
      allowed: canEdit,
      blocked: vehicle && !vehicle.axleConfigurationId ? "noAxles" : null,
      go: () => {
        if (vehicle) writeVehicleHandoff({ vehicleId: vehicle.id, open: "axle" });
        router.push("/customer-vehicles");
      },
    },
    {
      key: "report",
      icon: FileBarChart,
      allowed: true,
      blocked: null,
      go: () => {
        if (vehicle) writeReportVehicle(vehicle.id);
        router.push("/tyre-report");
      },
    },
  ];

  return (
    <div className="grid gap-6">
      <PageHeader title={t("title")} description={t("description")} />

      <section className="grid gap-3 rounded-2xl border border-border/70 bg-surface p-4" aria-labelledby="th-pick">
        <h2 id="th-pick" className="text-sm font-semibold">
          {t("pickTitle")}
        </h2>
        {error ? <Alert tone="error">{errorText(error)}</Alert> : null}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="th-customer" label={t("customer")}>
            <Select
              id="th-customer"
              value={customerId}
              disabled={loading}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setVehicleId("");
              }}
            >
              <option value="">{t("allCustomers")}</option>
              {customerList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="th-search" label={t("search")}>
            <Input
              id="th-search"
              type="search"
              dir="ltr"
              value={search}
              disabled={loading}
              placeholder={t("searchPlaceholder")}
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          <Field id="th-vehicle" label={t("vehicle")}>
            <Select
              id="th-vehicle"
              value={vehicleId}
              disabled={loading || !vehicleList.length}
              onChange={(e) => setVehicleId(e.target.value)}
            >
              <option value="">{loading ? t("loading") : tc("choose")}</option>
              {vehicleList.map((v) => (
                <option key={v.id} value={v.id}>
                  {`${v.plateNo} · ${customerName(v.customerId)}`}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {!loading && !error && !allVehicles.length ? (
          <Alert tone="info">{t("noVehicles")}</Alert>
        ) : !loading && !error && !vehicleList.length ? (
          <Alert tone="info">{t("noMatch")}</Alert>
        ) : null}
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {vehicle
            ? t("picked", { plate: vehicle.plateNo, customer: customerName(vehicle.customerId) })
            : t("pickHint")}
        </p>
      </section>

      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {actions.map(({ key, icon: Icon, allowed, blocked, go }) => {
          const disabled = !allowed || Boolean(blocked);
          return (
            <li key={key}>
              <button
                type="button"
                onClick={go}
                disabled={disabled}
                aria-describedby={`th-${key}-desc`}
                className="group grid h-full w-full gap-3 rounded-2xl border border-border/70 bg-surface p-4 text-start transition-colors hover:border-primary/60 hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="size-5" />
                  </span>
                  <ArrowRight className="size-4 text-muted-foreground rtl:rotate-180" aria-hidden />
                </span>
                <span className="text-base font-semibold">{t(`actions.${key}.title`)}</span>
                <span id={`th-${key}-desc`} className="text-sm text-muted-foreground">
                  {!allowed ? t("noPermission") : blocked ? t(blocked) : t(`actions.${key}.description`)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
