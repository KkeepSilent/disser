"use client";
import type { ClassSummary } from "@/lib/classes";
import { ClassSummaryList } from "./ClassSummaryList";
import { AppHeader } from "@/components/AppHeader";
import { AccountAchievements } from "@/components/AccountAchievements";
import { AccountDailyRewards } from "@/components/AccountDailyRewards";
import { useLanguage } from "@/components/LanguageProvider";
import type { AccountDashboard } from "@/lib/account";
import type { StaffUser } from "@/lib/server/staff-auth";
import { TelegramLogo } from "./TelegramLogo";
import Link from "next/link";
import { AccountCosmetics } from "@/components/AccountCosmetics";
import { AccountHistory } from "@/components/AccountHistory";
export function AccountPage({ classes, showTelegram, account, staff }: { classes: ClassSummary[]; showTelegram: boolean; account: AccountDashboard; staff: StaffUser | null }) {
  const { t, formatMoney, formatSignedMoney } = useLanguage();
  const stats = account.stats;
  const plate = account.daily_rewards.some(item => item.reward_key === "trades_50") ? "ring-2 ring-slate-400 bg-olive/10" : account.daily_rewards.some(item => item.reward_key === "trades_10") ? "ring-2 ring-amber-700 bg-accent/10" : "";
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
    <AppHeader username={account.user.username} balance={Number(account.user.balance)} staff={staff} />
    <section className="panel rounded-lg p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl">{t("Личный кабинет")}</h2>{showTelegram && <Link href="/account/settings#telegram" className="inline-flex gap-2 min-h-11 items-center text-sm text-accent underline"><TelegramLogo />Telegram</Link>}<Link href="/leaderboard" className="inline-flex min-h-11 items-center text-sm text-accent underline">{t("Таблица лидеров")}</Link><Link className="inline-flex min-h-11 items-center rounded-md bg-paper px-4 text-sm font-semibold text-accent" href="/account/settings">{t("Настройки аккаунта")}</Link></div><p className="mt-2 text-muted"><span className={`inline-block max-w-full [overflow-wrap:anywhere] rounded px-2 py-1 font-semibold ${plate}`}>{account.user.username}</span> · {t("Виртуальный баланс")}: {formatMoney(Number(account.user.balance))}</p>{classes.length > 0 && <h3 className="mt-4 font-semibold">{t("Личная практика и основной курс")}</h3>}<dl className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{[["Всего сделок", stats.total_trades], ["Прибыльных сделок", stats.winning_trades], ["Результат закрытых сделок", formatSignedMoney(Number(stats.total_pnl))], ["Прочитано уроков", stats.lessons_completed], ["Пройдено тестов", stats.tests_passed]].map(([label, value]) => <div key={label} className="rounded-md bg-paper p-3"><dt className="text-sm text-muted">{t(String(label))}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd></div>)}</dl></section>
    <ClassSummaryList classes={classes} />
    <AccountCosmetics rewards={account.daily_rewards} /><AccountHistory history={account.history} />
    <section className="panel my-5 rounded-lg p-5"><h2 className="text-xl">{t("Серия активных дней")}</h2><p className="mt-2">{t("Сейчас")}: {account.streak.current_streak} · {t("Лучшая серия")}: {account.streak.best_streak}</p><p className="mt-2 text-sm text-muted">{t("Активность: вход, симулятор, сделка, урок или тест. Календарный день — UTC.")}</p></section>
    <div className="grid items-stretch gap-5 lg:grid-cols-2"><AccountAchievements achievements={account.achievements} /><AccountDailyRewards rewards={account.daily_rewards} /></div>
  </main>;
}
