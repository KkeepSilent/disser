"use client";

import { NotificationBell } from "@/components/NotificationBell";
import { AppNavigation } from "@/components/AppNavigation";
import { LanguageToggle } from "@/components/LanguageToggle";
import { StaffSessionControls } from "@/components/StaffSessionControls";
import { useLanguage } from "@/components/LanguageProvider";
import type { StaffUser } from "@/lib/server/staff-auth";
import { usePreferences } from "@/components/PreferencesProvider";
import Link from "next/link";

export function AppHeader({ username, balance, staff }: { username: string; balance: number; staff: StaffUser | null }) {
  const { t, formatMoney } = useLanguage();
  const { preferences, rate } = usePreferences();
  const account = `${username} · ${formatMoney(balance)}`;

  return <header className="panel relative mb-6 grid items-center gap-4 rounded-lg px-5 py-4 lg:grid-cols-[minmax(0,1fr)_auto]">
    <div className="min-w-0">
      <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">TradeMind Education</h1>
      <AppNavigation />
    </div>
    <div className="flex flex-wrap items-center gap-2 sm:gap-3 lg:max-w-[500px] lg:justify-end">
      <NotificationBell />
      <LanguageToggle />
      <Link prefetch={false} href="/account" aria-label={`${t("Открыть личный кабинет")}: ${account}`} className="min-w-0 flex-1 truncate rounded-md sm:w-44 sm:flex-none bg-paper px-3 py-2 text-center text-sm font-semibold tabular-nums hover:bg-accent/10" title={account}>{account}</Link>
      <StaffSessionControls staff={staff} />
    </div>
    {preferences.currency !== "USD" && rate === null && <p role="status" className="text-xs text-muted lg:col-span-2">{t("Курс недоступен. Суммы пока показаны в USD.")}</p>}
  </header>;
}
