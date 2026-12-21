"use client";
import { localeOf } from "@/lib/translations";
import { Gift, LockKeyhole } from "lucide-react";
import { achievementCatalog, rewardCatalog, type AccountDashboard } from "@/lib/account";
import { useLanguage } from "@/components/LanguageProvider";
export function AccountDailyRewards({ rewards }: { rewards: AccountDashboard["daily_rewards"] }) {
  const { t, language } = useLanguage();
  return <section className="panel h-full rounded-lg p-5"><h2 className="text-xl">{t("Награды за практику")}</h2><ul className="mt-4 grid gap-3 sm:grid-cols-2">{rewardCatalog.map(reward => {
    const saved = rewards.find(item => item.reward_key === reward.id);
    const condition = achievementCatalog.find(item => item.id === reward.id)!;
    return <li key={reward.id} title={`${t("За достижение")}: ${t(condition.title)}`} className={`flex min-h-[148px] flex-col rounded-md p-3 ${saved ? "bg-accent/10" : "bg-paper"}`}><div className="flex items-center gap-2">{saved ? <Gift size={18} aria-hidden /> : <LockKeyhole size={16} aria-hidden />}<h3 className="font-semibold">{t(reward.title)}</h3></div><p className="mt-1 flex-1 text-sm text-muted">{t(reward.description)}</p><p className="mt-2 text-xs">{saved ? `${t("Получено")} · ${new Date(saved.unlocked_at).toLocaleDateString(localeOf(language), { timeZone: "UTC" })}` : `${t("За достижение")}: ${t(condition.title)}`}</p></li>;
  })}</ul></section>;
}
