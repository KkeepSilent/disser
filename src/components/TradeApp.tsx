"use client";

import { useLanguage } from "@/components/LanguageProvider";
import Link from "next/link";
import { useState } from "react";
import { ChartNoAxesCombined, Database, GraduationCap, ShieldCheck } from "lucide-react";
import { MentorPanel } from "@/components/MentorPanel";
import { Simulator } from "@/components/Simulator";
import { LanguageToggle } from "@/components/LanguageToggle";
import { StaffSessionControls } from "@/components/StaffSessionControls";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { MentorFeedback } from "@/lib/types";

export function TradeApp({ user, staff }: { user: AppUser; staff: StaffUser | null }) {
  const { t, formatMoney } = useLanguage();
  const [balance, setBalance] = useState(user.balance);
  const [feedback, setFeedback] = useState<MentorFeedback[]>([]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <header className="mb-6 flex flex-col justify-between gap-4 rounded-lg border border-ink/10 bg-white/72 px-5 py-4 shadow-panel md:flex-row md:items-center">
        <div>
          <h1 className="mt-1 text-2xl font-black sm:text-3xl">TradeMind Education</h1>
          <nav className="mt-2 flex gap-3 text-sm font-semibold">
            <Link href="/" className="px-2 py-1 rounded-md hover:bg-paper">{t("Симулятор")}</Link>
            <Link href="/obuchenie" className="px-2 py-1 rounded-md bg-steel/10 text-steel hover:bg-steel/20">{t("Обучение")}</Link>
          </nav>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <LanguageToggle />
          <span className="rounded-md bg-paper px-3 py-2 text-sm font-semibold">{t("Демо-режим")} · {user.username} · {formatMoney(balance)}
          </span>
          <StaffSessionControls staff={staff} />
        </div>
      </header>


      <section className="mb-6 grid gap-4 md:grid-cols-4">
        <Feature icon={<ChartNoAxesCombined size={21} />} title={t("Симулятор")} text={t("Сделки и баланс сохраняются в базе.")} />
        <Feature icon={<Database size={21} />} title="Supabase" text={t("Доступ к данным идёт через сервер.")} />
        <Feature icon={<ShieldCheck size={21} />} title={t("Рыночные данные")} text={t("Случайный рынок с обновлением раз в секунду.")} />
        <Feature icon={<GraduationCap size={21} />} title={t("Наставник")} text={t("Правила риска без платного ИИ.")} />
      </section>

      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <div className="min-w-0 space-y-5">
          <MentorPanel feedback={feedback} />
        </div>
        <Simulator
          balance={balance}
          onBalanceChange={setBalance}
          onFeedback={(next) => setFeedback((current) => [...next, ...current].slice(0, 12))}
          userId={user.id}
        />
      </div>
    </main>
  );
}

function Feature({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  const { t } = useLanguage();
  return (
    <article className="rounded-lg border border-ink/10 bg-white p-4">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md bg-paper text-steel">{icon}</div>
      <h2 className="font-bold">{t(title)}</h2>
      <p className="mt-1 text-sm leading-5 text-ink/65">{t(text)}</p>
    </article>
  );
}
