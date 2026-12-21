"use client";
import { localeOf } from "@/lib/translations";
import { useEffect, useState } from "react";
import { staffRequest } from "@/lib/staff-request";
import { useLanguage } from "@/components/LanguageProvider";
import { ContentPreview } from "@/components/ContentPreview";
type Message = { id: string; name: string; email: string; message: string; processed: boolean; created_at: string };
export function ContactInbox() {
  const { t, language } = useLanguage();
  const [messages, setMessages] = useState<Message[]>([]), [error, setError] = useState(""), [status, setStatus] = useState("active");
  const [page, setPage] = useState(1), [total, setTotal] = useState(0), [retry, setRetry] = useState(0), [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const controller = new AbortController(); setError(""); setBusy(true);
    void fetch(`/api/contact?status=${status}&page=${page}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      if (!controller.signal.aborted) { setMessages(data.messages); setTotal(data.total); }
    }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Не удалось загрузить сообщения."); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [status, page, retry]);
  async function close(id: string) {
    setPending(id); setError("");
    try { await staffRequest("/api/contact", "PATCH", { id }); setRetry(value => value + 1); }
    catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); }
    finally { setPending(null); }
  }
  return <section className="panel rounded-lg p-5"><h2 className="text-xl">{t("Сообщения посетителей")}</h2><nav aria-label={t("Статус обращения")} className="my-4 flex gap-2">{[{ value: "active", title: "Активные" }, { value: "closed", title: "Закрытые" }].map(item => <button key={item.value} aria-pressed={status === item.value} className={`min-h-11 rounded px-4 ${status === item.value ? "bg-accent/10 text-accent" : "bg-paper"}`} onClick={() => { setStatus(item.value); setPage(1); setMessages([]); }}>{t(item.title)}</button>)}</nav>{error && <p role="alert" className="text-coral-deep">{t(error)}</p>}{busy && <ContentPreview count={2} />}{!busy && !messages.length && !error && <p>{t("Сообщений пока нет.")}</p>}<div className="space-y-3">{!busy && messages.map(message => <article key={message.id} className="rounded-md bg-paper p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="break-all">{message.name} · {message.email}</h3><span className="text-sm">{t(message.processed ? "Закрытый" : "Активный")}</span></div><time className="text-xs text-muted" dateTime={message.created_at}>{new Date(message.created_at).toLocaleString(localeOf(language))}</time><p className="my-3 whitespace-pre-wrap break-words">{message.message}</p>{!message.processed && <button disabled={pending !== null} className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-50" onClick={() => void close(message.id)}>{t(pending === message.id ? "Обработка…" : "Закрыть обращение")}</button>}</article>)}</div><nav aria-label={t("Страницы обращений")} className="mt-4 flex items-center justify-between"><span>{page} / {Math.max(1, Math.ceil(total / 20))}</span><div className="flex gap-2"><button className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-40" disabled={page === 1} onClick={() => setPage(value => value - 1)}>{t("Назад")}</button><button className="min-h-11 rounded border border-ink/20 px-3 disabled:opacity-40" disabled={page * 20 >= total} onClick={() => setPage(value => value + 1)}>{t("Далее")}</button></div></nav></section>;
}
