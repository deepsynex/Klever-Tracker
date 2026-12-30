import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DeviceStockScreen } from "@/components/masters/screens/device-stock-screen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("masters.vm.deviceStock");
  return { title: t("title") };
}

export default function Page() {
  return <DeviceStockScreen />;
}
