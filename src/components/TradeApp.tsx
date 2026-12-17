"use client";

import { AppHeader } from "@/components/AppHeader";
import { GettingStarted } from "@/components/GettingStarted";
import { ExchangeRateWidget } from "@/components/ExchangeRateWidget";
import { SimulatorBoundary } from "@/components/SimulatorBoundary";
import { useState } from "react";
import { Simulator } from "@/components/Simulator";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { MentorFeedback } from "@/lib/types";

export function TradeApp({ user, staff, practiceLessonId }: { user: AppUser; staff: StaffUser | null; practiceLessonId?: string }) {
  const [balance, setBalance] = useState(user.balance);
  const [feedback, setFeedback] = useState<MentorFeedback[]>([]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <AppHeader username={user.username} balance={balance} staff={staff} />
      <ExchangeRateWidget />
      <GettingStarted userId={user.id} />
        <SimulatorBoundary><Simulator
          initialRewards={user.rewards}
          feedback={feedback}
          balance={balance}
          onBalanceChange={setBalance}
          onFeedback={(next) => setFeedback((current) => [...next, ...current].slice(0, 12))}
          userId={user.id}
          practiceLessonId={practiceLessonId}
        /></SimulatorBoundary>
    </main>
  );
}
