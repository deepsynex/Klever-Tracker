import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DeviceLogScreen } from "@/components/masters/screens/device-log-screen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("masters.am.deviceLog");
  return { title: t("title") };
}

export default function Page() {
  return <DeviceLogScreen />;
}
