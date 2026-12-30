"use client";

import {
  Cpu,
  CreditCard,
  Download,
  PackageCheck,
  Plus,
  Search,
  Trash2,
  TriangleAlert,
  Upload,
  Wrench,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState, type ClipboardEvent } from "react";
import { toast } from "sonner";
import { PANEL, Pager } from "@/components/masters/data-table";
import { downloadSheet, readSheetFile } from "@/components/masters/excel";
import { FormSection, KpiCards, PageHeader, StatusBadge } from "@/components/masters/page-header";
import { SuperAdminOnly } from "@/components/masters/vm-nav";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Sheet } from "@/components/ui/sheet";
import { MAX_IMPORT_BYTES } from "@/lib/account-management/driver-sheet";
import { formatInCompanyTz, useCompanyTimeZone } from "@/lib/company-time";
import {
  CREATE_DEVICE,
  CREATE_SIM,
  DEVICES_PAGE,
  type DeviceRecord,
  type DevicesPageResult,
  type SimRecord,
} from "@/lib/graphql/vehicle-management";
import { cn } from "@/lib/utils";
import {
  applyToAll,
  deviceVariables,
  EMPTY_DEVICE,
  EMPTY_SIM,
  filledRows,
  MAX_STOCK_ROWS,
  parseStockSheet,
  SHARED_DEVICE_FIELDS,
  SHARED_SIM_FIELDS,
  simVariables,
  splitPasted,
  stockTemplate,
  validateDeviceRows,
  validateSimRows,
  type DeviceDraft,
  type SimDraft,
  type StockKind,
} from "@/lib/vehicle-management/device-stock";
import { formatDate } from "@/lib/vehicle-management/helpers";
import { errorLabel, useErrorText, useVmLookups, useVmMutations, useVmQuery } from "@/lib/vehicle-management/use-vm";
import type { Errors } from "@/lib/vehicle-management/validation";

const DEVICE_TONE: Record<string, "ok" | "info" | "bad" | "muted"> = {
  in_stock: "info",
  installed: "ok",
  faulty: "bad",
  retired: "muted",
};

/**
 * Device stock: the company's GPS devices and SIMs. Add many at once (typed rows, or an Excel
 * sheet); they go into stock, unassigned, and a vehicle takes one from the Device & SIM tab's
 * dropdowns, which offer only unassigned stock. Platform admins only, like the Device & SIM tab.
 */
export function DeviceStockScreen() {
  return (
    <SuperAdminOnly>
      <DeviceStock />
    </SuperAdminOnly>
  );
}

function DeviceStock() {
  const t = useTranslations("masters.vm.deviceStock");
  const td = useTranslations("masters.vm.vehicles.device");
  const lookups = useVmLookups();
  const list = useVmQuery<DevicesPageResult>("devices", DEVICES_PAGE);
  const errorText = useErrorText();
  const zone = useCompanyTimeZone();

  const [kind, setKind] = useState<StockKind>("devices");
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [adding, setAdding] = useState<StockKind | null>(null);

  const devices = useMemo(
    () => (list.data?.devices.data ?? []).filter((d) => lookups.inScope(d.companyId)),
    [list.data, lookups],
  );
  const sims = useMemo(
    () => (list.data?.sims.data ?? []).filter((s) => lookups.inScope(s.companyId)),
    [list.data, lookups],
  );

  const q = text.trim().toLowerCase();
  const vehicleText = (id: string | null) => (id ? lookups.vehicleLabel(id).toLowerCase() : "");
  const shownDevices = devices
    .filter((d) => !status || d.status === status)
    .filter(
      (d) =>
        !q ||
        [d.imei, d.model ?? "", d.shipmentBatch ?? "", vehicleText(d.vehicleId)].some((v) =>
          v.toLowerCase().includes(q),
        ),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shownSims = sims
    .filter(
      (s) =>
        !status ||
        (status === "free" ? !s.vehicleId : status === "linked" ? Boolean(s.vehicleId) : s.status === status),
    )
    .filter(
      (s) => !q || [s.iccid, s.simNumber ?? "", vehicleText(s.vehicleId)].some((v) => v.toLowerCase().includes(q)),
    );
  const shownCount = kind === "devices" ? shownDevices.length : shownSims.length;
  const pageCount = Math.max(1, Math.ceil(shownCount / pageSize));
  const from = Math.min(page, pageCount - 1) * pageSize;

  const switchKind = (k: StockKind) => {
    setKind(k);
    setStatus("");
    setPage(0);
  };
  const canAdd = lookups.canEdit;

  const kpis =
    kind === "devices"
      ? [
          { key: "total", label: t("kpi.devices"), value: devices.length, icon: <Cpu />, tone: "primary" as const },
          {
            key: "stock",
            label: t("kpi.inStock"),
            value: devices.filter((d) => !d.vehicleId && d.status === "in_stock").length,
            icon: <PackageCheck />,
            tone: "ok" as const,
          },
          {
            key: "installed",
            label: t("kpi.installed"),
            value: devices.filter((d) => d.vehicleId).length,
            icon: <Cpu />,
            tone: "muted" as const,
          },
          {
            key: "faulty",
            label: t("kpi.faulty"),
            value: devices.filter((d) => d.status === "faulty" || d.status === "retired").length,
            icon: <Wrench />,
            tone: "bad" as const,
          },
        ]
      : [
          { key: "total", label: t("kpi.sims"), value: sims.length, icon: <CreditCard />, tone: "primary" as const },
          {
            key: "free",
            label: t("kpi.free"),
            value: sims.filter((s) => !s.vehicleId && s.status === "active").length,
            icon: <PackageCheck />,
            tone: "ok" as const,
          },
          {
            key: "linked",
            label: t("kpi.linked"),
            value: sims.filter((s) => s.vehicleId).length,
            icon: <CreditCard />,
            tone: "muted" as const,
          },
          {
            key: "inactive",
            label: t("kpi.inactive"),
            value: sims.filter((s) => s.status !== "active").length,
            icon: <TriangleAlert />,
            tone: "bad" as const,
          },
        ];

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button onClick={() => setAdding(kind)} disabled={!canAdd} title={canAdd ? undefined : t("pickCompany")}>
            <Plus aria-hidden />
            {kind === "devices" ? t("addDevices") : t("addSims")}
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("title")}>
        {(["devices", "sims"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={kind === k}
            onClick={() => switchKind(k)}
            className={cn(
              "inline-flex items-center gap-2 rounded-ctl border px-3.5 py-2 text-sm font-medium transition-colors",
              kind === k
                ? "border-primary/40 bg-primary-soft text-primary"
                : "border-border bg-surface text-muted-foreground hover:bg-surface-2",
            )}
          >
            {k === "devices" ? <Cpu className="size-4" aria-hidden /> : <CreditCard className="size-4" aria-hidden />}
            {t(`tabs.${k}`)}
            <span className="rounded-full bg-surface-2 px-2 text-xs tabular-nums">
              {k === "devices" ? devices.length : sims.length}
            </span>
          </button>
        ))}
      </div>

      <KpiCards loading={list.isPending} items={kpis} />

      {!canAdd && lookups.isSuccess ? <Alert tone="info">{t("pickCompany")}</Alert> : null}

      <div className={cn(PANEL, "grid gap-3 p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]")}>
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            className="ps-10"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPage(0);
            }}
            placeholder={kind === "devices" ? t("searchDevices") : t("searchSims")}
            aria-label={kind === "devices" ? t("searchDevices") : t("searchSims")}
          />
        </div>
        <Select
          aria-label={t("status")}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(0);
          }}
        >
          <option value="">{t("allStatuses")}</option>
          {kind === "devices" ? (
            (["in_stock", "installed", "faulty", "retired"] as const).map((s) => (
              <option key={s} value={s}>
                {td(`statuses.${s}`)}
              </option>
            ))
          ) : (
            <>
              <option value="free">{t("simFree")}</option>
              <option value="linked">{t("simLinked")}</option>
              {(["active", "suspended", "expired"] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`simStatuses.${s}`)}
                </option>
              ))}
            </>
          )}
        </Select>
      </div>

      {list.error ? (
        <Alert tone="error">{errorText(list.error)}</Alert>
      ) : list.isPending ? (
        <div className={cn(PANEL, "h-40 animate-pulse")} />
      ) : !shownCount ? (
        <div className={cn(PANEL, "p-8 text-center text-sm text-muted-foreground")}>
          {(kind === "devices" ? devices.length : sims.length) ? t("noMatch") : t(`empty.${kind}`)}
        </div>
      ) : (
        <div className={cn(PANEL, "min-w-0 overflow-hidden")}>
          <ul className="divide-y divide-border/60">
            {kind === "devices"
              ? shownDevices
                  .slice(from, from + pageSize)
                  .map((d) => (
                    <DeviceItem
                      key={d.id}
                      d={d}
                      vehicle={d.vehicleId ? lookups.vehicleLabel(d.vehicleId) : null}
                      zone={zone}
                    />
                  ))
              : shownSims
                  .slice(from, from + pageSize)
                  .map((s) => (
                    <SimItem key={s.id} s={s} vehicle={s.vehicleId ? lookups.vehicleLabel(s.vehicleId) : null} />
                  ))}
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

      {adding && lookups.companyId ? (
        <AddStockSheet
          kind={adding}
          companyId={lookups.companyId}
          companyName={lookups.company?.name ?? ""}
          existingDevices={list.data?.devices.data ?? []}
          existingSims={list.data?.sims.data ?? []}
          onClose={() => setAdding(null)}
        />
      ) : null}
    </div>
  );
}

function DeviceItem({ d, vehicle, zone }: { d: DeviceRecord; vehicle: string | null; zone: string }) {
  const t = useTranslations("masters.vm.deviceStock");
  const td = useTranslations("masters.vm.vehicles.device");
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <p className="truncate font-mono text-sm font-semibold" dir="ltr">
          {d.imei}
        </p>
        <p className="truncate text-xs text-muted-foreground">{d.model || t("noModel")}</p>
      </div>
      <div className="col-start-1 min-w-0 text-sm md:col-start-2 md:row-start-1">
        {vehicle ? (
          <span className="truncate font-medium">{vehicle}</span>
        ) : (
          <span className="text-muted-foreground">{t("unassigned")}</span>
        )}
      </div>
      <div className="col-start-1 min-w-0 text-xs text-muted-foreground md:col-start-3 md:row-start-1">
        {d.shipmentBatch ? <p className="truncate">{d.shipmentBatch}</p> : null}
        {d.warrantyExpiresAt ? <p>{t("warrantyUntil", { date: formatDate(d.warrantyExpiresAt) })}</p> : null}
        <p>
          {td("lastSeen")}: {d.lastSeenAt ? formatInCompanyTz(d.lastSeenAt, zone) : td("neverSeen")}
        </p>
      </div>
      <div className="col-start-2 row-start-1 md:col-start-4">
        <StatusBadge tone={DEVICE_TONE[d.status] ?? "muted"}>
          {DEVICE_TONE[d.status] ? td(`statuses.${d.status}`) : d.status}
        </StatusBadge>
      </div>
    </li>
  );
}

function SimItem({ s, vehicle }: { s: SimRecord; vehicle: string | null }) {
  const t = useTranslations("masters.vm.deviceStock");
  const known = ["active", "suspended", "expired"].includes(s.status);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <p className="truncate font-mono text-sm font-semibold" dir="ltr">
          {s.iccid}
        </p>
        <p className="truncate text-xs text-muted-foreground" dir="ltr">
          {s.simNumber || "—"}
        </p>
      </div>
      <div className="col-start-1 min-w-0 text-sm md:col-start-2 md:row-start-1">
        {vehicle ? (
          <span className="truncate font-medium">{vehicle}</span>
        ) : (
          <span className="text-muted-foreground">{t("unassigned")}</span>
        )}
      </div>
      <div className="col-start-2 row-start-1 md:col-start-3">
        <StatusBadge tone={s.status === "active" ? (s.vehicleId ? "ok" : "info") : "bad"}>
          {known ? t(`simStatuses.${s.status}`) : s.status}
        </StatusBadge>
      </div>
    </li>
  );
}

type Draft = DeviceDraft | SimDraft;

/**
 * Add many devices or SIMs to the company's stock: type rows (pasting a list of numbers into the
 * first field fills one row each), and/or load them from an Excel sheet; fill shared fields into
 * every row at once. Saved one by one, so a row the API refuses stays in the form with its error.
 */
function AddStockSheet({
  kind,
  companyId,
  companyName,
  existingDevices,
  existingSims,
  onClose,
}: {
  kind: StockKind;
  companyId: string;
  companyName: string;
  existingDevices: DeviceRecord[];
  existingSims: SimRecord[];
  onClose: () => void;
}) {
  const t = useTranslations("masters.vm.deviceStock");
  const td = useTranslations("masters.vm.vehicles.device");
  const tc = useTranslations("masters.common");
  const tv = useTranslations("validation");
  const { run, refresh } = useVmMutations();
  const errorText = useErrorText();
  const fileRef = useRef<HTMLInputElement>(null);

  const isDevices = kind === "devices";
  const empty: Draft = isDevices ? EMPTY_DEVICE : EMPTY_SIM;
  const mainKey = isDevices ? "imei" : "iccid";
  const fields: Array<{ key: string; label: string; type?: string; mono?: boolean; placeholder?: string }> = isDevices
    ? [
        { key: "imei", label: `${td("imei")} *`, mono: true, placeholder: "356307042441013" },
        { key: "model", label: td("model"), placeholder: "Teltonika FMC130" },
        { key: "protocol", label: td("protocol"), placeholder: "Codec 8 Extended" },
        { key: "shipmentBatch", label: td("shipmentBatch") },
        { key: "warrantyExpiresAt", label: td("warrantyExpiresAt"), type: "date" },
      ]
    : [
        { key: "iccid", label: `${td("iccid")} *`, mono: true, placeholder: "8997101234567890123" },
        { key: "simNumber", label: td("simNumber"), placeholder: "+971 50 123 4567" },
        { key: "provider", label: t("provider"), placeholder: "du / Etisalat" },
      ];
  const sharedKeys: readonly string[] = isDevices ? SHARED_DEVICE_FIELDS : SHARED_SIM_FIELDS;

  const [rows, setRows] = useState<Draft[]>([{ ...empty }, { ...empty }, { ...empty }]);
  const [shared, setShared] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<number, Errors>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const pending = progress !== null;

  const count = filledRows(rows as Array<Record<string, string>>).length;
  const setCell = (i: number, key: string, value: string) => {
    setRows((rs) => rs.map((r, j) => (j === i ? ({ ...r, [key]: value } as Draft) : r)));
    setErrors((e) => {
      if (!e[i]?.[key]) return e;
      const rest = { ...e[i] };
      delete rest[key];
      return { ...e, [i]: rest };
    });
  };
  // A list of numbers pasted into a row's first field: one row each, from that row down.
  const onPasteMain = (i: number, e: ClipboardEvent<HTMLInputElement>) => {
    const parts = splitPasted(e.clipboardData.getData("text"));
    if (!parts) return;
    e.preventDefault();
    setRows((rs) => {
      const next = [...rs];
      parts.forEach((p, k) => {
        const at = i + k;
        next[at] = { ...(next[at] ?? empty), [mainKey]: p } as Draft;
      });
      return next.slice(0, MAX_STOCK_ROWS);
    });
    setErrors({});
  };

  const importFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setProblem(null);
    setNotice(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setProblem(t("import.tooBig", { max: MAX_IMPORT_BYTES / (1024 * 1024) }));
      return;
    }
    let sheet;
    try {
      sheet = await readSheetFile(file);
    } catch {
      setProblem(t("import.unreadable"));
      return;
    }
    const parsed = isDevices ? parseStockSheet("devices", sheet) : parseStockSheet("sims", sheet);
    if (!parsed) {
      setProblem(t("import.missingColumn", { column: isDevices ? "IMEI" : "ICCID" }));
      return;
    }
    const kept = filledRows(rows as Array<Record<string, string>>) as Draft[];
    const merged = [...kept, ...parsed.rows];
    if (merged.length > MAX_STOCK_ROWS) {
      setProblem(t("import.tooManyRows", { max: MAX_STOCK_ROWS, count: merged.length }));
      return;
    }
    if (!parsed.rows.length && !parsed.lossyRows.length) {
      setProblem(t("import.noRows"));
      return;
    }
    setRows(merged.length ? merged : [{ ...empty }]);
    setErrors({});
    setNotice(t("import.loaded", { count: parsed.rows.length }));
    if (parsed.lossyRows.length) {
      setProblem(`${tv("numberAsText")} ${t("import.rows", { rows: parsed.lossyRows.join(", ") })}`);
    }
  };

  const save = async () => {
    setProblem(null);
    setNotice(null);
    const filled = filledRows(rows as Array<Record<string, string>>) as Draft[];
    if (!filled.length) {
      setProblem(t("nothingToAdd"));
      return;
    }
    const found = isDevices
      ? validateDeviceRows(filled as DeviceDraft[], existingDevices)
      : validateSimRows(filled as SimDraft[], existingSims);
    setRows(filled);
    setErrors(found);
    if (Object.keys(found).length) {
      setProblem(t("fixRows", { count: Object.keys(found).length }));
      return;
    }

    const failed: Draft[] = [];
    const failedErrors: Record<number, Errors> = {};
    let added = 0;
    setProgress({ done: 0, total: filled.length });
    // One at a time: the API isn't flooded and a refused row keeps its own error.
    for (const [i, r] of filled.entries()) {
      try {
        await run(
          isDevices ? CREATE_DEVICE : CREATE_SIM,
          isDevices ? deviceVariables(r as DeviceDraft, companyId) : simVariables(r as SimDraft, companyId),
        );
        added++;
      } catch (err) {
        failedErrors[failed.length] = { [mainKey]: `server:${errorText(err)}` };
        failed.push(r);
      }
      setProgress({ done: i + 1, total: filled.length });
    }
    setProgress(null);
    if (added) {
      await refresh();
      toast.success(isDevices ? t("addedDevices", { count: added }) : t("addedSims", { count: added }));
    }
    if (!failed.length) {
      onClose();
      return;
    }
    setRows(failed);
    setErrors(failedErrors);
    setProblem(t("someFailed", { count: failed.length }));
  };

  return (
    <Sheet
      open
      size="xl"
      onOpenChange={(open) => !open && !pending && onClose()}
      title={isDevices ? t("addDevicesTitle", { company: companyName }) : t("addSimsTitle", { company: companyName })}
      description={isDevices ? t("addDevicesHint") : t("addSimsHint")}
      footer={
        <>
          <span className="me-auto text-sm text-muted-foreground" aria-live="polite">
            {progress ? t("progress", progress) : t("rowCount", { count })}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {tc("cancel")}
          </Button>
          <Button onClick={() => void save()} disabled={pending || !count}>
            <Plus aria-hidden />
            {isDevices ? t("saveDevices", { count }) : t("saveSims", { count })}
          </Button>
        </>
      }
    >
      <div className="grid gap-5">
        <FormSection title={t("import.title")} description={t("import.description")} columns={1}>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                void downloadSheet(
                  stockTemplate(kind),
                  isDevices ? "device-stock-template.xlsx" : "sim-stock-template.xlsx",
                )
              }
            >
              <Download aria-hidden />
              {t("import.template")}
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={pending}>
              <Upload aria-hidden />
              {t("import.choose")}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="sr-only"
              aria-label={t("import.choose")}
              onChange={(e) => void importFile(e.target.files?.[0])}
            />
          </div>
        </FormSection>

        <FormSection title={t("shared.title")} description={t("shared.description")} columns={isDevices ? 2 : 1}>
          {fields
            .filter((f) => sharedKeys.includes(f.key))
            .map((f) => (
              <Field key={f.key} id={`shared-${f.key}`} label={f.label}>
                <Input
                  id={`shared-${f.key}`}
                  type={f.type}
                  value={shared[f.key] ?? ""}
                  placeholder={f.placeholder}
                  onChange={(e) => setShared((s) => ({ ...s, [f.key]: e.target.value }))}
                />
              </Field>
            ))}
          <div className={isDevices ? "sm:col-span-2" : undefined}>
            <Button
              variant="secondary"
              size="sm"
              disabled={!Object.values(shared).some((v) => v.trim())}
              onClick={() => setRows((rs) => applyToAll(rs as Array<Record<string, string>>, shared) as Draft[])}
            >
              {t("shared.apply")}
            </Button>
          </div>
        </FormSection>

        {problem ? <Alert tone="error">{problem}</Alert> : null}
        {notice ? <Alert tone="success">{notice}</Alert> : null}

        <section className="grid gap-2" aria-label={t("rowsTitle")}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{t("rowsTitle")}</h3>
            <span className="text-xs text-muted-foreground">
              {t("pasteHint", { field: isDevices ? "IMEI" : "ICCID" })}
            </span>
          </div>
          <ol className="grid gap-2">
            {rows.map((r, i) => (
              <li
                key={i}
                className={cn(
                  "grid gap-2 rounded-xl border p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-start",
                  errors[i] ? "border-destructive/40 bg-destructive/5" : "border-border/70",
                )}
              >
                <span className="pt-2 text-xs font-semibold text-muted-foreground tabular-nums">{i + 1}</span>
                <div className={cn("grid gap-2", isDevices ? "sm:grid-cols-2 lg:grid-cols-5" : "sm:grid-cols-3")}>
                  {fields.map((f) => {
                    const id = `row-${i}-${f.key}`;
                    const err = errors[i]?.[f.key];
                    return (
                      <Field key={f.key} id={id} label={f.label} error={err ? errorLabel(tv, err) : undefined}>
                        <Input
                          id={id}
                          type={f.type}
                          dir={f.mono ? "ltr" : undefined}
                          inputMode={f.mono ? "numeric" : undefined}
                          autoComplete="off"
                          className={f.mono ? "font-mono" : undefined}
                          value={(r as Record<string, string>)[f.key] ?? ""}
                          placeholder={f.placeholder}
                          aria-invalid={err ? true : undefined}
                          disabled={pending}
                          onChange={(e) => setCell(i, f.key, e.target.value)}
                          onPaste={f.key === mainKey ? (e) => onPasteMain(i, e) : undefined}
                        />
                      </Field>
                    );
                  })}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="sm:mt-6"
                  aria-label={t("removeRow", { n: i + 1 })}
                  disabled={pending || rows.length === 1}
                  onClick={() => {
                    setRows((rs) => rs.filter((_, j) => j !== i));
                    setErrors({});
                  }}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ol>
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={pending || rows.length >= MAX_STOCK_ROWS}
              onClick={() => setRows((rs) => [...rs, { ...empty }])}
            >
              <Plus aria-hidden />
              {t("addRow")}
            </Button>
          </div>
        </section>
      </div>
    </Sheet>
  );
}
