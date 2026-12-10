"use client";

import { AppNavigation } from "@/components/AppNavigation";
import { LanguageToggle } from "@/components/LanguageToggle";
import { StaffSessionControls } from "@/components/StaffSessionControls";
import { useLanguage } from "@/components/LanguageProvider";
import type { StaffUser } from "@/lib/server/staff-auth";

export function AppHeader({ username, balance, staff }: { username: string; balance: number; staff: StaffUser | null }) {
  const { formatMoney } = useLanguage();
  const account = `${username} · ${formatMoney(balance)}`;

  return <header className="panel mb-6 grid items-center gap-4 rounded-lg px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
    <div className="min-w-0">
      <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">TradeMind Education</h1>
      <AppNavigation />
    </div>
    <div className="flex flex-wrap items-center gap-3 md:max-w-[440px] md:justify-end">
      <LanguageToggle />
      <span className="w-44 shrink-0 truncate rounded-md bg-paper px-3 py-2 text-center text-sm font-semibold tabular-nums" title={account}>{account}</span>
      <StaffSessionControls staff={staff} />
    </div>
  </header>;
}
