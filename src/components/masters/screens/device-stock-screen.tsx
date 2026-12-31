"use client";

import { Cpu, CreditCard, Download, PackageCheck, Plus, Search, TriangleAlert, Upload, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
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
  buildStockRows,
  deviceVariables,
  EMPTY_DEVICE,
  EMPTY_SIM,
  MAX_STOCK_ROWS,
  parseStockSheet,
  SHARED_DEVICE_FIELDS,
  SHARED_SIM_FIELDS,
  simVariables,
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
    // The platform's shared stock (no company) shows whichever company is chosen.
    () => (list.data?.devices.data ?? []).filter((d) => !d.companyId || lookups.inScope(d.companyId)),
    [list.data, lookups],
  );
  const sims = useMemo(
    () => (list.data?.sims.data ?? []).filter((s) => !s.companyId || lookups.inScope(s.companyId)),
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
  // No company needed: with none chosen at the top, new devices and SIMs go into the platform's shared stock.
  const canAdd = lookups.isSuccess;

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
          <Button onClick={() => setAdding(kind)} disabled={!canAdd}>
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

      {adding ? (
        <AddStockSheet
          kind={adding}
          companyId={lookups.companyId}
          companyName={lookups.company?.name ?? null}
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
 * Add many devices or SIMs at once: a list of numbers (one per line) with one set of details for
 * all of them, and/or rows from an Excel sheet (their empty cells take those details). Saved one by
 * one, so an entry the API refuses stays in the form and its reason is listed.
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
  companyId: string | null;
  companyName: string | null;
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

  const [numbers, setNumbers] = useState("");
  const [fileRows, setFileRows] = useState<Draft[]>([]);
  const [shared, setShared] = useState<Record<string, string>>({});
  const [issues, setIssues] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const pending = progress !== null;

  // One device (or SIM) typed in the form; many come from the Excel file.
  const typed = numbers.trim() ? [numbers.trim()] : [];
  const typedCount = typed.length;
  const count = typedCount + fileRows.length;
  const labelOf = (key: string) => fields.find((f) => f.key === key)?.label.replace(" *", "") ?? key;
  /** "356…013: IMEI already registered" lines for the problems found, by entry. */
  const describe = (rows: Draft[], found: Record<number, Errors>) =>
    Object.entries(found).map(([i, errs]) => {
      const row = rows[Number(i)] as Record<string, string>;
      const what = Object.entries(errs)
        .map(([key, code]) => `${labelOf(key)}: ${errorLabel(tv, code as string)}`)
        .join("; ");
      return `${row[mainKey] || `#${Number(i) + 1}`}: ${what}`;
    });

  const importFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setProblem(null);
    setNotice(null);
    setIssues([]);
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
    if (!parsed.rows.length && !parsed.lossyRows.length) {
      setProblem(t("import.noRows"));
      return;
    }
    const merged = [...fileRows, ...parsed.rows];
    if (typedCount + merged.length > MAX_STOCK_ROWS) {
      setProblem(t("import.tooManyRows", { max: MAX_STOCK_ROWS, count: typedCount + merged.length }));
      return;
    }
    setFileRows(merged);
    setNotice(t("import.loaded", { count: parsed.rows.length }));
    if (parsed.lossyRows.length) {
      setProblem(`${tv("numberAsText")} ${t("import.rows", { rows: parsed.lossyRows.join(", ") })}`);
    }
  };

  const save = async () => {
    setProblem(null);
    setNotice(null);
    setIssues([]);
    const rows = buildStockRows(
      mainKey,
      empty as Record<string, string>,
      typed,
      shared,
      fileRows as Array<Record<string, string>>,
    ) as Draft[];
    if (!rows.length) {
      setProblem(t("nothingToAdd"));
      return;
    }
    if (rows.length > MAX_STOCK_ROWS) {
      setProblem(t("import.tooManyRows", { max: MAX_STOCK_ROWS, count: rows.length }));
      return;
    }
    const found = isDevices
      ? validateDeviceRows(rows as DeviceDraft[], existingDevices)
      : validateSimRows(rows as SimDraft[], existingSims);
    if (Object.keys(found).length) {
      setProblem(t("fixRows", { count: Object.keys(found).length }));
      setIssues(describe(rows, found));
      return;
    }

    // Entries before `typedCount` came from the list box, the rest from the file: a refused one goes back where it came from.
    const failedTyped: string[] = [];
    const failedFile: Draft[] = [];
    const failedLines: string[] = [];
    let added = 0;
    setProgress({ done: 0, total: rows.length });
    // One at a time: the API isn't flooded and a refused entry keeps its own reason.
    for (const [i, r] of rows.entries()) {
      try {
        await run(
          isDevices ? CREATE_DEVICE : CREATE_SIM,
          isDevices ? deviceVariables(r as DeviceDraft, companyId) : simVariables(r as SimDraft, companyId),
        );
        added++;
      } catch (err) {
        const main = (r as Record<string, string>)[mainKey];
        failedLines.push(`${main}: ${errorText(err)}`);
        if (i < typedCount) failedTyped.push(main);
        else failedFile.push(r);
      }
      setProgress({ done: i + 1, total: rows.length });
    }
    setProgress(null);
    if (added) {
      await refresh();
      toast.success(isDevices ? t("addedDevices", { count: added }) : t("addedSims", { count: added }));
    }
    if (!failedLines.length) {
      onClose();
      return;
    }
    setNumbers(failedTyped[0] ?? "");
    setFileRows(failedFile);
    setProblem(t("someFailed", { count: failedLines.length }));
    setIssues(failedLines);
  };

  return (
    <Sheet
      open
      size="xl"
      onOpenChange={(open) => !open && !pending && onClose()}
      title={
        companyName
          ? isDevices
            ? t("addDevicesTitle", { company: companyName })
            : t("addSimsTitle", { company: companyName })
          : isDevices
            ? t("addDevicesShared")
            : t("addSimsShared")
      }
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

        {fileRows.length ? (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{t("fromFile", { count: fileRows.length })}</span>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setFileRows([])}>
              {t("clearFile")}
            </Button>
          </div>
        ) : null}

        <FormSection title={t("shared.title")} description={t("shared.description")} columns={isDevices ? 2 : 1}>
          <div>
            <Field id="stock-numbers" label={fields[0].label}>
              <Input
                id="stock-numbers"
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
                placeholder={fields[0].placeholder}
                value={numbers}
                disabled={pending}
                onChange={(e) => setNumbers(e.target.value)}
              />
            </Field>
          </div>
          {fields
            .filter((f) => sharedKeys.includes(f.key))
            .map((f) => (
              <Field key={f.key} id={`shared-${f.key}`} label={f.label}>
                <Input
                  id={`shared-${f.key}`}
                  type={f.type}
                  value={shared[f.key] ?? ""}
                  placeholder={f.placeholder}
                  disabled={pending}
                  onChange={(e) => setShared((v) => ({ ...v, [f.key]: e.target.value }))}
                />
              </Field>
            ))}
        </FormSection>

        {problem ? (
          <Alert tone="error">
            <p>{problem}</p>
            {issues.length ? (
              <ul className="mt-1 list-disc ps-5 text-xs" dir="auto">
                {issues.map((line, k) => (
                  <li key={k}>{line}</li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}
        {notice ? <Alert tone="success">{notice}</Alert> : null}
      </div>
    </Sheet>
  );
}
