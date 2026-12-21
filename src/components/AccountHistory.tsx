"use client";
import { localeOf } from "@/lib/translations";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLanguage } from "@/components/LanguageProvider";
import type { AccountDashboard } from "@/lib/account";
export function AccountHistory({ history }: { history: AccountDashboard["history"] }) {
  const { t, formatMoney, formatSignedMoney, language } = useLanguage();
  return <section className="panel mt-5 rounded-lg p-5"><h2 className="text-xl">{t("Результаты по дням")}</h2><p className="mt-2 text-sm text-muted">{history[0]?.day} — {history.at(-1)?.day} · UTC · {t("Результат закрытых сделок без бонусов")}</p><div className="mt-4 h-64" role="img" aria-label={`${t("Результаты по дням")}: ${history.map(item => `${item.day}: ${formatSignedMoney(Number(item.pnl))}`).join("; ")}`}><ResponsiveContainer width="100%" height="100%"><LineChart data={history} margin={{ left: 16, right: 12, top: 12, bottom: 8 }}><CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" /><XAxis dataKey="day" minTickGap={30} tickFormatter={value => new Date(`${value}T00:00:00Z`).toLocaleDateString(localeOf(language), { day: "numeric", month: "short", timeZone: "UTC" })} tick={{ fill: "var(--chart-muted)", fontSize: 11 }} /><YAxis tickFormatter={value => formatMoney(Number(value))} width={90} tick={{ fill: "var(--chart-muted)", fontSize: 11 }} /><Tooltip formatter={value => [formatSignedMoney(Number(value)), t("Результат")]} contentStyle={{ background: "var(--surface)", border: "1px solid var(--chart-grid)" }} /><Line type="linear" dataKey="pnl" stroke="var(--chart-ma-fast)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} /></LineChart></ResponsiveContainer></div></section>;
}
