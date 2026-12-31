"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { FormSection, StatusBadge } from "@/components/masters/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatInCompanyTz, useCompanyTimeZone } from "@/lib/company-time";
import {
  CREATE_DEVICE,
  CREATE_SIM,
  DEVICE_STATUSES,
  DEVICES_PAGE,
  UPDATE_DEVICE,
  UPDATE_SIM_VEHICLE,
  type DeviceRecord,
  type DevicesPageResult,
  type SimRecord,
} from "@/lib/graphql/vehicle-management";
import {
  NEW_DEVICE,
  NEW_SIM,
  NO_DEVICE,
  NO_SIM,
  planDeviceChanges,
  planSimChanges,
  selectableDevices,
  selectableSims,
  simOfVehicle,
  statusAfterUninstall,
} from "@/lib/vehicle-management/device-sim";
import { dateInputValue, textOrNull } from "@/lib/vehicle-management/helpers";
import { useErrorText, useVmLookups, useVmMutations, useVmQuery } from "@/lib/vehicle-management/use-vm";
import { normalizeImei, validateDevice, validateNewSim } from "@/lib/vehicle-management/validation";

type Form = {
  /** NO_DEVICE, NEW_DEVICE or a device id. */
  device: string;
  imei: string;
  model: string;
  protocol: string;
  shipmentBatch: string;
  warrantyExpiresAt: string;
  status: string;
  /** NO_SIM, NEW_SIM or a SIM id. */
  sim: string;
  simNumber: string;
  iccid: string;
};

/** The device's own fields, from a saved device or empty for a new one. */
function deviceFields(d: DeviceRecord | undefined) {
  return {
    imei: d?.imei ?? "",
    model: d?.model ?? "",
    protocol: d?.protocol ?? "",
    shipmentBatch: d?.shipmentBatch ?? "",
    warrantyExpiresAt: dateInputValue(d?.warrantyExpiresAt),
    // In a vehicle, a stock device becomes installed; faulty stays faulty.
    status: !d || d.status === "in_stock" ? "installed" : d.status,
  };
}

/**
 * Vehicle details → Device & SIM: the tracking device in this vehicle and the SIM in it. Pick a
 * device from the company's stock, register a new one, swap or remove it; the old one goes back
 * to stock. SIMs link to the vehicle in the API, so the SIM is chosen here too. Platform admins only.
 */
export function VehicleDeviceTab({ vehicleId }: { vehicleId: string }) {
  const tv = useTranslations("masters.vm.vehicles");
  const t = useTranslations("masters.vm.vehicles.device");
  const tc = useTranslations("masters.common");
  const lookups = useVmLookups();
  const list = useVmQuery<DevicesPageResult>("devices", DEVICES_PAGE);
  const { run, refresh, failInto } = useVmMutations();
  const errorText = useErrorText();
  const zone = useCompanyTimeZone();

  const companyId = lookups.vehicleCompanyId(vehicleId) ?? "";
  const devices = list.data?.devices.data ?? [];
  const sims = list.data?.sims.data ?? [];
  const installed = devices.find((d) => d.vehicleId === vehicleId);
  const currentSim = simOfVehicle(sims, vehicleId);

  // Starts from the saved state once the lists are in; reset after each save.
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  if (list.isPending || !lookups.isSuccess) return <p className="text-[13px] text-muted-foreground">{tv("loading")}</p>;
  if (list.error) return <Alert tone="error">{errorText(list.error)}</Alert>;

  const saved: Form = {
    device: installed?.id ?? NO_DEVICE,
    ...deviceFields(installed),
    sim: currentSim?.id ?? NO_SIM,
    simNumber: "",
    iccid: "",
  };
  const f = form ?? saved;
  const update = (patch: Partial<Form>) => setForm({ ...f, ...patch });
  const set = (key: keyof Form) => (e: { target: { value: string } }) => update({ [key]: e.target.value });

  const deviceOptions = selectableDevices(devices, companyId, vehicleId).sort((a, b) => a.imei.localeCompare(b.imei));
  const simOptions = selectableSims(sims, companyId, vehicleId, currentSim?.id ?? null);
  const chosen = devices.find((d) => d.id === f.device);
  const canEdit = lookups.can("core", "edit");

  const chooseDevice = (device: string) =>
    update({ device, ...deviceFields(device === NEW_DEVICE || device === NO_DEVICE ? undefined : devices.find((d) => d.id === device)) });

  const save = async () => {
    const found = {
      ...(f.device === NEW_DEVICE
        ? validateDevice({ imei: f.imei, vehicleId, status: f.status }, devices.filter((d) => d.id !== installed?.id))
        : {}),
      ...(f.device !== NO_DEVICE && f.sim === NEW_SIM ? validateNewSim(f, sims) : {}),
    };
    setErrors(found);
    if (Object.keys(found).length) return;

    const details = {
      model: textOrNull(f.model),
      protocol: textOrNull(f.protocol),
      shipmentBatch: textOrNull(f.shipmentBatch),
      warrantyExpiresAt: f.warrantyExpiresAt || null,
      status: f.status,
    };
    const plan = planDeviceChanges(installed?.id ?? null, f.device);
    setPending(true);
    try {
      // Out first: a vehicle carries one device at a time.
      if (plan.uninstall && installed) {
        await run(UPDATE_DEVICE, { id: installed.id, vehicleId: null, status: statusAfterUninstall(installed.status) }, { previous: installed });
      }
      // A device from the platform's shared stock (no company) joins the vehicle's company.
      if (plan.install && chosen) {
        const join = chosen.companyId ? {} : { companyId };
        await run(UPDATE_DEVICE, { id: chosen.id, vehicleId, ...join, ...details }, { previous: chosen });
      }
      if (plan.keep && installed) await run(UPDATE_DEVICE, { id: installed.id, ...details }, { previous: installed });
      if (plan.create) await run(CREATE_DEVICE, { companyId, vehicleId, imei: normalizeImei(f.imei), ...details });
    } catch (err) {
      failInto(err, setErrors);
      await refresh();
      setPending(false);
      return;
    }
    // The SIM goes with the device: no device in the vehicle, no SIM.
    try {
      const simPlan = planSimChanges({
        sims,
        vehicleId: f.device === NO_DEVICE ? "" : vehicleId,
        choice: f.sim,
        currentSimId: currentSim?.id ?? null,
      });
      for (const id of simPlan.unlink) {
        await run(UPDATE_SIM_VEHICLE, { id, vehicleId: null }, { previous: { vehicleId: "linked" } });
      }
      if (simPlan.link) await run(UPDATE_SIM_VEHICLE, { id: simPlan.link, vehicleId });
      if (simPlan.create) {
        await run(CREATE_SIM, { companyId, vehicleId, simNumber: textOrNull(f.simNumber), iccid: f.iccid.replace(/\s+/g, ""), status: "active" });
      }
      toast.success(tc("saved"));
    } catch (err) {
      toast.error(`${t("simSaveFailed")} ${errorText(err)}`);
    } finally {
      await refresh();
      setForm(null);
      setPending(false);
    }
  };

  const deviceLabel = (d: DeviceRecord) =>
    `${d.imei}${d.model ? ` · ${d.model}` : ""}${d.vehicleId === vehicleId ? ` (${t("current")})` : ` (${t(`statuses.${d.status}`)})`}`;
  const simLabel = (s: SimRecord) => `${s.simNumber ? `${s.simNumber} · ${s.iccid}` : s.iccid}${s.vehicleId === vehicleId ? ` (${t("current")})` : ""}`;
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <FormSection title={t("title")} description={t("description")} columns={2}>
        <div className="sm:col-span-2">
          <Field id="vd-device" label={t("device")} hint={installed && f.device !== installed.id ? t("swapNote", { imei: installed.imei }) : undefined}>
            <Select id="vd-device" value={f.device} onChange={(e) => chooseDevice(e.target.value)} disabled={!canEdit}>
              <option value={NO_DEVICE}>{t("noDevice")}</option>
              {deviceOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {deviceLabel(d)}
                </option>
              ))}
              <option value={NEW_DEVICE}>{t("registerNew")}</option>
            </Select>
          </Field>
        </div>

        {f.device !== NO_DEVICE ? (
          <>
            {f.device === NEW_DEVICE ? (
              <Field id="vd-imei" label={`${t("imei")} *`} error={errors.imei} hint={t("imeiHint")}>
                <Input id="vd-imei" value={f.imei} onChange={set("imei")} inputMode="numeric" autoComplete="off" dir="ltr" autoFocus />
              </Field>
            ) : (
              <Field id="vd-imei" label={t("imei")} hint={t("imeiLocked")}>
                <Input id="vd-imei" value={f.imei} disabled dir="ltr" />
              </Field>
            )}
            <Field id="vd-status" label={tc("status")}>
              <Select id="vd-status" value={f.status} onChange={set("status")} disabled={!canEdit}>
                {DEVICE_STATUSES.filter((s) => s !== "in_stock").map((s) => (
                  <option key={s} value={s}>
                    {t(`statuses.${s}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="vd-model" label={t("model")}>
              <Input id="vd-model" value={f.model} onChange={set("model")} placeholder="Teltonika FMB920" disabled={!canEdit} />
            </Field>
            <Field id="vd-protocol" label={t("protocol")}>
              <Input id="vd-protocol" value={f.protocol} onChange={set("protocol")} placeholder="Codec 8 Extended" disabled={!canEdit} />
            </Field>
            <Field id="vd-warranty" label={t("warrantyExpiresAt")}>
              <Input id="vd-warranty" type="date" value={f.warrantyExpiresAt} onChange={set("warrantyExpiresAt")} disabled={!canEdit} />
            </Field>
            <Field id="vd-batch" label={t("shipmentBatch")}>
              <Input id="vd-batch" value={f.shipmentBatch} onChange={set("shipmentBatch")} disabled={!canEdit} />
            </Field>
            {chosen ? (
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
                {t("lastSeen")}: {chosen.lastSeenAt ? formatInCompanyTz(chosen.lastSeenAt, zone) : t("neverSeen")}
                {chosen.status === "faulty" ? <StatusBadge tone="bad">{t("statuses.faulty")}</StatusBadge> : null}
              </p>
            ) : null}
          </>
        ) : installed ? (
          <p className="text-xs text-muted-foreground sm:col-span-2">{t("removeNote", { imei: installed.imei })}</p>
        ) : null}
      </FormSection>

      {f.device !== NO_DEVICE ? (
        <FormSection title={t("sim")} description={t("simDescription")} columns={2}>
          <div className="sm:col-span-2">
            <Field id="vd-sim" label={t("sim")}>
              <Select id="vd-sim" value={f.sim} onChange={set("sim")} disabled={!canEdit}>
                <option value={NO_SIM}>{t("noSim")}</option>
                {simOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {simLabel(s)}
                  </option>
                ))}
                <option value={NEW_SIM}>{t("addSim")}</option>
              </Select>
            </Field>
          </div>
          {f.sim === NEW_SIM ? (
            <>
              <Field id="vd-sim-number" label={t("simNumber")} error={errors.simNumber}>
                <Input id="vd-sim-number" value={f.simNumber} onChange={set("simNumber")} inputMode="tel" dir="ltr" />
              </Field>
              <Field id="vd-iccid" label={`${t("iccid")} *`} error={errors.iccid} hint={t("iccidHint")}>
                <Input id="vd-iccid" value={f.iccid} onChange={set("iccid")} inputMode="numeric" autoComplete="off" dir="ltr" />
              </Field>
            </>
          ) : null}
        </FormSection>
      ) : null}

      {canEdit ? (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setForm(null)} disabled={!dirty || pending}>
            {tc("reset")}
          </Button>
          <Button type="submit" disabled={!dirty || pending}>
            {pending ? tc("saving") : tc("save")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
