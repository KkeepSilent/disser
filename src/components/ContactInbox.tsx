"use client";
import { useState } from "react";
import { staffRequest } from "@/components/StaffDashboard";
import { useLanguage } from "@/components/LanguageProvider";
type Message = { id: string; name: string; email: string; message: string; processed: boolean; created_at: string };

export function ContactInbox() {
  const { t } = useLanguage();
  const [messages, setMessages] = useState<Message[]>([]), [error, setError] = useState(""), [loaded, setLoaded] = useState(false);
  async function load() { try { setMessages((await staffRequest("/api/contact")).messages); setLoaded(true); setError(""); } catch { setError("Не удалось загрузить сообщения."); } }
  return <details className="panel mb-5 rounded-lg p-5" onToggle={event => { if (event.currentTarget.open && !loaded) void load(); }}><summary className="cursor-pointer font-semibold">{t("Сообщения посетителей")}</summary><div className="mt-4 space-y-3">{error && <p role="alert" className="text-coral-deep">{t(error)}</p>}{loaded && !messages.length && <p>{t("Сообщений пока нет.")}</p>}{messages.map(message => <article key={message.id} className="rounded-md bg-paper p-4"><h3>{message.name} · {message.email}</h3><time className="text-xs text-muted" dateTime={message.created_at}>{new Date(message.created_at).toLocaleString()}</time><p className="my-3 whitespace-pre-wrap break-words">{message.message}</p><button disabled={message.processed} className="min-h-11 rounded-md border border-ink/20 px-3 disabled:opacity-60" onClick={async () => { try { await staffRequest("/api/contact", "PATCH", { id: message.id }); await load(); } catch { setError("Не удалось выполнить запрос."); } }}>{t(message.processed ? "Обработано" : "Пометить обработанным")}</button></article>)}</div></details>;
}
