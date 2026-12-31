"use client";

import { Building2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { ALL_COMPANIES, useCompanyScope } from "@/lib/vehicle-management/company-scope";
import { useVmLookups } from "@/lib/vehicle-management/use-vm";

/**
 * A compact company dropdown for the panels next to a vehicle picker (History, Heatmap, Multi
 * tracking, Detailed and Live tracking). Only platform accounts see it; company users only ever
 * have their own company. The choice is shared with every page (CompanyScopeProvider).
 * `onChange` runs after the choice changes, e.g. to clear a track drawn for another company.
 */
export function CompanySelect({
  id = "company-select",
  className,
  labelClassName,
  selectClassName,
  onChange,
}: {
  id?: string;
  className?: string;
  labelClassName?: string;
  selectClassName?: string;
  onChange?: (companyId: string) => void;
}) {
  const t = useTranslations("masters.vm.company");
  const { setSelected } = useCompanyScope();
  const lookups = useVmLookups();
  if (!lookups.isPlatform) return null;

  return (
    <div className={className ?? "space-y-1.5"}>
      <Label htmlFor={id} className={labelClassName ?? "flex items-center gap-1.5 text-xs font-medium"}>
        <Building2 className="size-3.5 text-primary" aria-hidden />
        {t("label")}
      </Label>
      <Select
        id={id}
        value={lookups.companyId ?? ALL_COMPANIES}
        className={selectClassName}
        onChange={(e) => {
          setSelected(e.target.value);
          onChange?.(e.target.value);
        }}
      >
        <option value={ALL_COMPANIES}>{t("allShort")}</option>
        {lookups.companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
    </div>
  );
}
