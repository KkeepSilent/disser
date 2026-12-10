"use client";

import { AppHeader } from "@/components/AppHeader";
import { useState } from "react";
import { Simulator } from "@/components/Simulator";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { MentorFeedback } from "@/lib/types";

export function TradeApp({ user, staff }: { user: AppUser; staff: StaffUser | null }) {
  const [balance, setBalance] = useState(user.balance);
  const [feedback, setFeedback] = useState<MentorFeedback[]>([]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <AppHeader username={user.username} balance={balance} staff={staff} />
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
