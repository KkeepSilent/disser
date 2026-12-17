"use client";
import { useCallback, useEffect, useState } from "react";
import { staffRequest } from "@/lib/staff-request";
import { useLanguage } from "@/components/LanguageProvider";
import type { Tournament } from "@/lib/tournaments";
const empty = { title: "", event_date: "", description: "", prize_type: "none", prize_pool: "0", participant_limit: "", limited: false, prizes: [] as string[] };
export function TournamentManagement() {
  const { t, formatMoney } = useLanguage();
  const [events, setEvents] = useState<Tournament[]>([]), [form, setForm] = useState(empty), [editing, setEditing] = useState<string | null>(null), [pending, setPending] = useState(false), [error, setError] = useState("");
  const refresh = useCallback(async () => { try { setEvents((await staffRequest("/api/staff/tournaments")).tournaments); } catch { setError("Не удалось выполнить запрос."); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const set = (key: string, value: string) => setForm(current => ({ ...current, [key]: value }));
  async function mutate(id?: string) {
    if (pending) return; setPending(true); setError("");
    try {
      if (id) await staffRequest(`/api/staff/tournaments/${id}`, "DELETE");
      else {
        await staffRequest(editing ? `/api/staff/tournaments/${editing}` : "/api/staff/tournaments", editing ? "PATCH" : "POST", { ...form, participant_limit: form.limited ? Number(form.participant_limit) : null, prize_pool: form.prize_type === "none" ? 0 : Number(form.prize_pool), prizes: form.prize_type === "none" ? [] : form.prizes.map(Number) });
        setEditing(null); setForm(empty);
      }
      await refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); } finally { setPending(false); }
  }
  const input = "mt-1 block min-h-11 w-full rounded border border-ink/20 px-3";
  return <section className="panel rounded-lg p-5"><h2 className="text-xl">{t("Управление турнирами")}</h2><form className="mt-4 grid gap-4 md:grid-cols-2" onSubmit={event => { event.preventDefault(); void mutate(); }}>
    <label className="text-sm">{t("Название турнира")}<input required minLength={3} maxLength={120} value={form.title} onChange={event => set("title", event.target.value)} className={input} /></label>
    <label className="text-sm">{t("Дата проведения")} (UTC)<input type="date" required min="2000-01-01" max="2099-12-31" value={form.event_date} onChange={event => set("event_date", event.target.value)} className={input} /></label>
    <label className="text-sm md:col-span-2">{t("Описание турнира")}<textarea maxLength={4000} value={form.description} onChange={e => set("description", e.target.value)} className={`${input} p-3`} rows={3} /></label>
    <label className="text-sm">{t("Участники")}<select value={form.limited ? "limited" : "unlimited"} onChange={e => setForm(f => ({ ...f, limited: e.target.value === "limited", participant_limit: f.participant_limit || "10" }))} className={input}><option value="unlimited">{t("Без ограничений")}</option><option value="limited">{t("Ограниченное количество")}</option></select></label>
    {form.limited && <label className="text-sm">{t("Количество участников")}<input type="number" min={1} max={100000} required value={form.participant_limit} onChange={e => set("participant_limit", e.target.value)} className={input} /></label>}
    <label className="text-sm">{t("Вид призов")}<select className={input} value={form.prize_type} onChange={e => set("prize_type", e.target.value)}><option value="none">{t("Без призов")}</option><option value="virtual">{t("Виртуальный баланс")}</option><option value="external">{t("Внешние призы")}</option></select></label>
    {form.prize_type !== "none" && <><label className="text-sm">{t("Призовой пул")} (USD)<input type="number" min="0.01" max="1000000000" step="0.01" required className={input} value={form.prize_pool} onChange={e => set("prize_pool", e.target.value)} /></label>
      <label className="text-sm">{t("Призовые места")}<input type="number" min="1" max="100" required className={input} value={form.prizes.length || ""} onChange={e => { const count = Math.max(0, Math.min(100, Number(e.target.value))); setForm(f => ({ ...f, prizes: Array.from({ length: count }, (_, i) => f.prizes[i] ?? "") })); }} /></label>
      <div className="grid grid-cols-2 gap-3 md:col-span-2">{form.prizes.map((prize, i) => <label key={i} className="text-sm">#{i + 1} · USD<input type="number" required min="0.01" max="1000000000" step="0.01" value={prize} className={input} onChange={e => setForm(f => ({ ...f, prizes: f.prizes.map((p, index) => index === i ? e.target.value : p) }))} /></label>)}</div></>}
    <div className="flex gap-3 md:col-span-2"><button disabled={pending} className="min-h-11 rounded bg-accent px-4 text-white disabled:opacity-50">{t(editing ? "Сохранить" : "Создать турнир")}</button>{editing && <button type="button" className="min-h-11 px-3" onClick={() => { setEditing(null); setForm(empty); }}>{t("Отмена")}</button>}</div>
  </form>{error && <p role="alert" className="my-3 text-coral-deep">{t(error)}</p>}<ul className="mt-5 space-y-3">{events.map(event => <li key={event.id} className="flex flex-wrap items-center justify-between gap-3 rounded bg-paper p-3"><div className="min-w-0"><span className="break-words">{event.title} · {event.event_date}</span><p className="text-xs text-muted">{event.prize_type !== "none" ? `${t("Призовой пул")}: ${formatMoney(Number(event.prize_pool))} · ` : ""}{event.participant_limit ?? t("Без ограничений")}{event.settled_at ? ` · ${t("Завершён")}` : ""}</p></div><div className="flex gap-2"><button className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-40" disabled={pending || Boolean(event.settled_at)} onClick={() => { setEditing(event.id); setForm({ title: event.title, event_date: event.event_date, description: event.description, prize_type: event.prize_type, prize_pool: String(event.prize_pool), prizes: event.prizes.map(String), limited: event.participant_limit !== null, participant_limit: event.participant_limit === null ? "" : String(event.participant_limit) }); }}>{t("Редактировать")}</button><button className="min-h-11 rounded border border-ink/20 px-3 text-coral-deep disabled:opacity-40" disabled={pending || Boolean(event.settled_at)} onClick={() => { if (window.confirm(t("Удалить турнир и регистрации участников?"))) void mutate(event.id); }}>{t("Удалить")}</button></div></li>)}</ul></section>;
}
