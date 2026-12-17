"use client";
import { useCallback, useEffect, useState } from "react";
import { staffRequest } from "@/lib/staff-request";
import { useLanguage } from "@/components/LanguageProvider";
type Event = { id: string; title: string; event_date: string };
export function TournamentManagement() {
  const { t } = useLanguage();
  const [events, setEvents] = useState<Event[]>([]), [title, setTitle] = useState(""), [date, setDate] = useState(""), [editing, setEditing] = useState<string | null>(null), [pending, setPending] = useState(false), [error, setError] = useState("");
  const refresh = useCallback(async () => { try { setEvents((await staffRequest("/api/staff/tournaments")).tournaments); } catch { setError("Не удалось выполнить запрос."); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function mutate(id?: string) {
    if (pending) return; setPending(true); setError("");
    try {
      if (id) await staffRequest(`/api/staff/tournaments/${id}`, "DELETE");
      else { await staffRequest(editing ? `/api/staff/tournaments/${editing}` : "/api/staff/tournaments", editing ? "PATCH" : "POST", { title, event_date: date }); setEditing(null); setTitle(""); setDate(""); }
      await refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); } finally { setPending(false); }
  }
  return <section className="panel rounded-lg p-5"><h2 className="text-xl">{t("Управление турнирами")}</h2><form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); void mutate(); }}><label className="text-sm">{t("Название турнира")}<input required minLength={3} maxLength={120} value={title} onChange={event => setTitle(event.target.value)} className="mt-1 block min-h-11 rounded border border-ink/20 px-3" /></label><label className="text-sm">{t("Дата проведения")} (UTC)<input type="date" required min="2000-01-01" max="2099-12-31" value={date} onChange={event => setDate(event.target.value)} className="mt-1 block min-h-11 rounded border border-ink/20 px-3" /></label><button disabled={pending} className="min-h-11 rounded bg-accent px-4 text-white disabled:opacity-50">{t(editing ? "Сохранить" : "Создать турнир")}</button>{editing && <button type="button" className="min-h-11 px-3" onClick={() => { setEditing(null); setTitle(""); setDate(""); }}>{t("Отмена")}</button>}</form>{error && <p role="alert" className="my-3 text-coral-deep">{t(error)}</p>}<ul className="mt-5 space-y-3">{events.map(event => <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 rounded bg-paper p-3"><span className="break-words">{event.title} · {event.event_date}</span><div className="flex gap-2"><button className="min-h-11 rounded border border-ink/20 px-3" disabled={pending} onClick={() => { setEditing(event.id); setTitle(event.title); setDate(event.event_date); }}>{t("Редактировать")}</button><button className="min-h-11 rounded border border-ink/20 px-3 text-coral-deep" disabled={pending} onClick={() => { if (window.confirm(t("Удалить турнир и регистрации участников?"))) void mutate(event.id); }}>{t("Удалить")}</button></div></li>)}</ul></section>;
}
