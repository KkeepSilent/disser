"use client";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { ContentPreview } from "@/components/ContentPreview";
import { useLanguage } from "@/components/LanguageProvider";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
type Leader = { rank: number | null; username: string; equity: number | null; total_pnl: number; last_profitable_trade_at: string | null };
export function Leaderboard({ user, staff }: { user: AppUser; staff: StaffUser | null }) {
  const { t, formatMoney, formatSignedMoney } = useLanguage();
  const [leaders, setLeaders] = useState<Leader[]>([]), [page, setPage] = useState(1), [total, setTotal] = useState(0), [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController(); setError(""); setBusy(true);
    void fetch(`/api/leaderboard?valuation=equity&page=${page}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      if (!controller.signal.aborted) { setLeaders(data.leaders); setTotal(data.total); }
    }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [page]);
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8"><AppHeader username={user.username} balance={user.balance} staff={staff} /><section className="panel rounded-lg p-5"><h2 className="text-2xl">{t("Таблица лидеров")}</h2><p className="mt-2 text-sm text-muted">{t("Рейтинг по оценочной стоимости личного счёта. При недоступной оценке место не присваивается.")}</p>{error && <p role="alert" className="mt-3 text-coral-deep">{t(error)}</p>}{busy && <div className="mt-4"><ContentPreview count={4} /></div>}<div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b border-ink/15"><th className="p-3">#</th><th className="p-3">{t("Логин")}</th><th className="p-3">{t("Оценочный капитал")}</th><th className="p-3">{t("Результат закрытых сделок")}</th></tr></thead><tbody>{!busy && leaders.map(leader => <tr key={leader.username} className={`border-b border-ink/10 ${leader.username === user.username ? "bg-accent/10" : ""}`}><td className="p-3">{leader.rank ?? "—"}</td><td className="p-3 font-semibold">{leader.username}</td><td className="p-3 tabular-nums">{leader.equity == null ? "—" : formatMoney(Number(leader.equity))}</td><td className="p-3 tabular-nums">{formatSignedMoney(Number(leader.total_pnl))}</td></tr>)}</tbody></table></div><nav aria-label={t("Страницы рейтинга")} className="mt-4 flex justify-between gap-3"><span>{page} / {Math.max(1, Math.ceil(total / 20))}</span><div className="flex gap-2"><button className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-40" disabled={page === 1} onClick={() => setPage(value => value - 1)}>{t("Назад")}</button><button className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-40" disabled={page * 20 >= total} onClick={() => setPage(value => value + 1)}>{t("Далее")}</button></div></nav></section></main>;
}
