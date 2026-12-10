"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { AppNavigation } from "@/components/AppNavigation";
import { useState } from "react";
import { Simulator } from "@/components/Simulator";
import { LanguageToggle } from "@/components/LanguageToggle";
import { StaffSessionControls } from "@/components/StaffSessionControls";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { MentorFeedback } from "@/lib/types";

export function TradeApp({ user, staff }: { user: AppUser; staff: StaffUser | null }) {
  const { formatMoney } = useLanguage();
  const [balance, setBalance] = useState(user.balance);
  const [feedback, setFeedback] = useState<MentorFeedback[]>([]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <header className="panel mb-6 grid items-center gap-4 rounded-lg px-5 py-4 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">TradeMind Education</h1>
          <AppNavigation />
        </div>
        <div className="flex flex-wrap items-center gap-3 md:max-w-[440px] md:justify-end">
          <LanguageToggle />
          <span className="w-44 shrink-0 truncate rounded-md bg-paper px-3 py-2 text-center text-sm font-semibold tabular-nums" title={`${user.username} · ${formatMoney(balance)}`}>{user.username} · {formatMoney(balance)}
          </span>
          <StaffSessionControls staff={staff} />
        </div>
      </header>
        <Simulator
          feedback={feedback}
          balance={balance}
          onBalanceChange={setBalance}
          onFeedback={(next) => setFeedback((current) => [...next, ...current].slice(0, 12))}
          userId={user.id}
        />
    </main>
  );
}
