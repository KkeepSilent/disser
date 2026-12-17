"use client";
import { rewardCatalog, type AccountDashboard } from "@/lib/account";
import { useLanguage } from "@/components/LanguageProvider";
export function AccountCosmetics({ rewards }: { rewards: AccountDashboard["daily_rewards"] }) {
  const { t } = useLanguage();
  const collection = rewardCatalog.filter(reward => reward.type === "cosmetic" && rewards.some(item => item.reward_key === reward.id));
  if (!collection.length) return null;
  return <section className="panel mt-5 rounded-lg p-5"><h2 className="text-xl">{t("Коллекция профиля")}</h2><ul className="mt-3 flex flex-wrap gap-3">{collection.map(item => <li key={item.id} className="flex items-center gap-2 rounded-full bg-accent/10 px-4 py-2" title={t(item.description)}><span aria-hidden className="text-xl font-semibold text-accent">{item.mark}</span><span className="text-sm">{t(item.title)}</span></li>)}</ul></section>;
}
