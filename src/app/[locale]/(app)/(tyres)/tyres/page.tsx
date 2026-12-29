import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TyresHomeScreen } from "@/components/tyres/tyres-home-screen";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("masters.tyres.home");
  return { title: t("title") };
}

export default function Page() {
  return <TyresHomeScreen />;
}
