"use client";
import { localeOf } from "@/lib/translations";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { ContentPreview } from "@/components/ContentPreview";
import { useLanguage } from "@/components/LanguageProvider";
import { tournamentTabs, type Tournament } from "@/lib/tournaments";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
export function TournamentPage({ user, staff }: { user: AppUser; staff: StaffUser | null }) {
  const { t, language, formatMoney, formatSignedMoney } = useLanguage();
  const [status, setStatus] = useState("active"), [search, setSearch] = useState(""), [page, setPage] = useState(1), [total, setTotal] = useState(0), [retry, setRetry] = useState(0);
  const [events, setEvents] = useState<Tournament[]>([]), [error, setError] = useState(""), [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController(); setError(""); setBusy(true);
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ status, q: search.trim(), page: String(page) });
      void fetch(`/api/tournaments?${params}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
        const data = await response.json(); if (!response.ok) throw new Error(data.error);
        if (!controller.signal.aborted) { setEvents(data.tournaments); setTotal(data.total); }
      }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [status, search, page, retry]);
  async function register(event: Tournament) {
    if (pending) return; setPending(event.id); setError("");
    try {
      const response = await fetch(`/api/tournaments/${event.id}/register`, { method: event.registered ? "DELETE" : "POST", signal: AbortSignal.timeout(15000) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      setRetry(value => value + 1);
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); }
    finally { setPending(null); }
  }
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8"><AppHeader username={user.username} balance={user.balance} staff={staff} /><section className="panel rounded-lg p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl">{t("Турниры")}</h2><Link className="text-accent underline" href="/leaderboard">{t("Таблица лидеров")}</Link></div><div className="my-5 flex flex-wrap items-end justify-between gap-3"><nav aria-label={t("Категории турниров")} className="flex flex-wrap gap-2">{tournamentTabs.map(tab => <button key={tab.value} aria-pressed={status === tab.value} className={`min-h-11 rounded px-4 ${status === tab.value ? "bg-accent/10 text-accent" : "bg-paper"}`} onClick={() => { setStatus(tab.value); setPage(1); setEvents([]); }}>{t(tab.title)}</button>)}</nav><label className="text-sm">{t("Поиск по названию")}<input type="search" maxLength={100} value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} className="ml-2 min-h-11 rounded border border-ink/20 px-3" /></label></div>{error && <p role="alert" className="mb-3 text-coral-deep">{t(error)}</p>}{busy && <ContentPreview count={3} />}<div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{!busy && events.map(event => <article key={event.id} className="rounded-md bg-paper p-4"><h3 className="break-words text-lg">{event.title}</h3><time dateTime={event.event_date} className="mt-2 block text-sm text-muted">{new Date(`${event.event_date}T00:00:00Z`).toLocaleDateString(localeOf(language), { timeZone: "UTC" })}</time><p className="mt-3 whitespace-pre-wrap break-words text-sm">{event.description}</p>{event.prize_type !== "none" && <div className="mt-3 space-y-1 text-sm"><p>{t("Призовой пул")}: {formatMoney(Number(event.prize_pool))} · {t(event.prize_type === "virtual" ? "Виртуальный баланс" : "Внешние призы")}</p><p>{event.prizes.map((prize, i) => `#${i + 1}: ${formatMoney(Number(prize))}`).join(" · ")}</p></div>}<p className="my-3 text-sm">{t("Участники")}: {event.participants}{event.participant_limit !== null ? ` / ${event.participant_limit}` : ""} · {t(event.registered ? "Вы зарегистрированы" : "Вы не зарегистрированы")}</p>{status !== "past" && <button className="min-h-11 rounded bg-accent px-4 text-sm font-semibold text-white disabled:opacity-50" disabled={pending !== null || (!event.registered && event.participant_limit !== null && event.participants >= event.participant_limit)} onClick={() => void register(event)}>{t(pending === event.id ? "Обработка…" : event.registered ? "Отменить регистрацию" : "Зарегистрироваться")}</button>}{event.results && event.results.length > 0 && <ol className="mt-3 space-y-2 border-t border-ink/10 pt-3 text-sm">{event.results.map(result => <li key={result.place}>#{result.place} · {result.username} · {formatSignedMoney(Number(result.pnl))}{Number(result.prize) > 0 ? ` · +${formatMoney(Number(result.prize))}` : ""}</li>)}</ol>}</article>)}</div>{!busy && !events.length && !error && <p className="py-5 text-muted">{t("Турниров не найдено.")}</p>}<nav aria-label={t("Страницы турниров")} className="mt-5 flex items-center justify-between"><span>{page} / {Math.max(1, Math.ceil(total / 12))}</span><div className="flex gap-2"><button className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-40" disabled={page === 1} onClick={() => setPage(value => value - 1)}>{t("Назад")}</button><button className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-40" disabled={page * 12 >= total} onClick={() => setPage(value => value + 1)}>{t("Далее")}</button></div></nav></section></main>;
}
