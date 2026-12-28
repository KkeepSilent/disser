"use client";

import { AppHeader } from "@/components/AppHeader";
import { GettingStarted } from "@/components/GettingStarted";
import { ExchangeRateWidget } from "@/components/ExchangeRateWidget";
import { SimulatorBoundary } from "@/components/SimulatorBoundary";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useLanguage } from "./LanguageProvider";
const SpotMarket = dynamic(() => import("./SpotMarket").then(module => module.SpotMarket), { ssr: false });
import { Simulator } from "@/components/Simulator";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { MentorFeedback } from "@/lib/types";
import type { TradeNote } from "@/lib/classes";

export function TradeApp({ user, staff, practiceLessonId, notes }: { user: AppUser; staff: StaffUser | null; practiceLessonId?: string; notes?: Promise<TradeNote[]> }) {
  const [balance, setBalance] = useState(user.balance);
  const [spot, setSpot] = useState(false);
  const { t } = useLanguage();
  const [feedback, setFeedback] = useState<MentorFeedback[]>([]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <AppHeader username={user.username} balance={balance} staff={staff} />
      <ExchangeRateWidget />
      <GettingStarted userId={user.id} />
      {!practiceLessonId && <div className="mb-4 flex gap-2">{["Учебные позиции", "Спот"].map((label, index) =>
        <button key={label} aria-pressed={spot === Boolean(index)} className={`min-h-11 rounded px-4 ${spot === Boolean(index) ? "bg-accent text-white" : "bg-paper"}`} onClick={() => setSpot(Boolean(index))}>{t(label)}</button>)}</div>}
        <SimulatorBoundary>{spot && !practiceLessonId ? <SpotMarket onBalanceChange={setBalance} /> : <Simulator
          initialRewards={user.rewards}
          notes={notes}
          feedback={feedback}
          balance={balance}
          onBalanceChange={setBalance}
          onFeedback={(next) => setFeedback((current) => [...next, ...current].slice(0, 12))}
          userId={user.id}
          practiceLessonId={practiceLessonId}
        />}</SimulatorBoundary>
    </main>
  );
}
