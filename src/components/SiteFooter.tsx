"use client";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
import { AppInstallation } from "@/components/AppInstallation";
import { ThemeToggle } from "@/components/ThemeToggle";

export function SiteFooter() {
  const { t } = useLanguage();
  return <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-6 gap-y-2 px-6 pb-6 text-sm text-steel"><Link className="py-2 underline" href="/privacy">{t("Политика данных")}</Link><Link className="py-2 underline" href="/terms">{t("Условия использования")}</Link><Link className="py-2 underline" href="/cookies">{t("Политика cookie")}</Link><Link className="py-2 underline" href="/data-sources">{t("Источник данных")}</Link><Link className="py-2 underline" href="/contact">{t("Обратная связь")}</Link><AppInstallation /><ThemeToggle /></footer>;
}
