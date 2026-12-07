"use client";
import Link from "next/link";
import { LessonList } from "@/components/LessonList";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";
import { StaffSessionControls } from "@/components/StaffSessionControls";
import type { StaffUser } from "@/lib/server/staff-auth";

export function LearningPage({ staff }: { staff: StaffUser | null }) {
  const { t } = useLanguage();
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-ink/10 bg-white/80 px-5 py-4 shadow-panel">
      <div><h1 className="text-2xl font-black sm:text-3xl">{t("Обучение")}</h1><p className="mt-1 text-sm text-ink/70">{t("Лекции и тесты для осознанных торговых решений.")}</p></div>
      <div className="flex flex-wrap items-center gap-3"><LanguageToggle /><StaffSessionControls staff={staff} /><Link href="/" className="inline-flex min-h-11 items-center rounded-md border border-ink/15 bg-white px-4 text-sm font-semibold hover:bg-paper">← {t("Назад к симулятору")}</Link></div>
    </header>
    <LessonList />
  </main>;
}
