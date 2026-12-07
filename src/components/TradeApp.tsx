"use client";

import { useLanguage } from "@/components/LanguageProvider";
import Link from "next/link";
import { useState } from "react";
import { ChartNoAxesCombined, Database, GraduationCap, ShieldCheck } from "lucide-react";
import { MentorPanel } from "@/components/MentorPanel";
import { Simulator } from "@/components/Simulator";
import { UserManagement } from "@/components/UserManagement";
import type { AppUser } from "@/lib/server/auth";
import type { MentorFeedback } from "@/lib/types";

export function TradeApp({ user }: { user: AppUser }) {
  const { t, language, setLanguage, formatMoney } = useLanguage();
  const [balance, setBalance] = useState(user.balance);
  const [feedback, setFeedback] = useState<MentorFeedback[]>([]);
  const [demoVersion, setDemoVersion] = useState(0);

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
          <button
            type="button"
            className="inline-flex h-11 w-12 items-center justify-center rounded-md border border-ink/15 bg-white transition hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-steel"
            aria-label={language === "ru" ? "Русский: переключить на английский" : "English: switch to Russian"}
            title={language === "ru" ? "Русский → English" : "English → Русский"}
            onClick={() => setLanguage(language === "ru" ? "en" : "ru")}
          >
            <svg aria-hidden="true" viewBox="0 0 30 20" width="30" height="20" className="overflow-hidden rounded-sm ring-1 ring-ink/10">
              {language === "ru" ? <>
                <path fill="#fff" d="M0 0h30v20H0z" />
                <path fill="#0039a6" d="M0 6.667h30v6.666H0z" />
                <path fill="#d52b1e" d="M0 13.333h30V20H0z" />
              </> : <>
                <path fill="#012169" d="M0 0h30v20H0z" />
                <path stroke="#fff" strokeWidth="4" d="m0 0 30 20M30 0 0 20" />
                <path stroke="#c8102e" strokeWidth="1.8" d="m0 0 30 20M30 0 0 20" />
                <path stroke="#fff" strokeWidth="7" d="M15 0v20M0 10h30" />
                <path stroke="#c8102e" strokeWidth="4" d="M15 0v20M0 10h30" />
              </>}
            </svg>
          </button>
          <span className="rounded-md bg-paper px-3 py-2 text-sm font-semibold">{t("Демо-режим")} · {user.username} · {formatMoney(balance)}
          </span>
        </div>
      </header>
      <UserManagement
        currentUserId={user.id}
        onSelfBalanceChange={setBalance}
        onDemoReset={(nextBalance) => {
          setBalance(nextBalance);
          setFeedback([]);
          setDemoVersion((version) => version + 1);
        }}
      />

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
          key={demoVersion}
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
