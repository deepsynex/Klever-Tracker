import type { ReactNode } from "react";
import { CompanyPicker } from "@/components/masters/company-picker";
import { ModuleGuard } from "@/components/masters/vm-nav";

/** Tyres sections (/customers, /customer-vehicles, /tyre-masters). A route group, so it adds nothing to the URL. */
export default function TyresLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1400px] gap-4">
      <div className="print:hidden">
        <CompanyPicker />
      </div>
      <ModuleGuard which="tyres">{children}</ModuleGuard>
    </div>
  );
}
