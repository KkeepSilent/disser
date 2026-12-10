"use client";
import { AppNavigation } from "@/components/AppNavigation";
import { LessonList } from "@/components/LessonList";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";
import { StaffSessionControls } from "@/components/StaffSessionControls";
import type { StaffUser } from "@/lib/server/staff-auth";

export function LearningPage({ staff }: { staff: StaffUser | null }) {
  const { t } = useLanguage();
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
    <header className="panel mb-6 grid items-center gap-4 rounded-lg px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0"><h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{t("Обучение")}</h1><AppNavigation /></div>
      <div className="flex flex-wrap items-center gap-3 md:max-w-[440px] md:justify-end"><LanguageToggle /><StaffSessionControls staff={staff} /></div>
    </header>
    <LessonList />
  </main>;
}
