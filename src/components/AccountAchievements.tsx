"use client";
import { localeOf } from "@/lib/translations";
import { Award, LockKeyhole } from "lucide-react";
import { achievementCatalog, type AccountDashboard } from "@/lib/account";
import { useLanguage } from "@/components/LanguageProvider";
export function AccountAchievements({ achievements }: { achievements: AccountDashboard["achievements"] }) {
  const { t, language } = useLanguage();
  return <section className="panel h-full rounded-lg p-5"><h2 className="text-xl">{t("Достижения")}</h2><ul className="mt-4 grid gap-3 sm:grid-cols-2">{achievementCatalog.map(item => {
    const saved = achievements.find(a => a.achievement_id === item.id);
    return <li key={item.id} className={`flex min-h-[148px] flex-col rounded-md p-3 ${saved ? "bg-accent/10" : "bg-paper"}`}><div className="flex items-center gap-2">{saved ? <Award size={18} aria-hidden /> : <LockKeyhole size={16} aria-hidden />}<h3 className="font-semibold">{t(item.title)}</h3></div><p className="mt-1 flex-1 text-sm text-muted">{t(item.description)}</p><p className="mt-2 text-xs">{saved ? new Date(saved.unlocked_at).toLocaleDateString(localeOf(language), { timeZone: "UTC" }) : t("Ещё не получено")}</p></li>;
  })}</ul></section>;
}
