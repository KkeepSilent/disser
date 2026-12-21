"use client";
import { localeOf } from "@/lib/translations";
import { Bell, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
type Item = { id: string; kind: string; data: { key?: string; type?: string; title?: string; amount?: number; symbol?: string; quantity?: number; place?: number }; created_at: string; read_at: string | null };
export function NotificationBell() {
  const { t, formatMoney, language } = useLanguage();
  const [open, setOpen] = useState(false), [items, setItems] = useState<Item[]>([]), [unread, setUnread] = useState(0), [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const load = useCallback(async () => { try { const r = await fetch("/api/notifications", { cache: "no-store", signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(); const data = await r.json(); setItems(data.items); setUnread(data.unread); setError(""); } catch { setError("Не удалось загрузить уведомления."); } }, []);
  useEffect(() => { void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 60000); return () => clearInterval(timer); }, [load]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  async function read() { try { const r = await fetch("/api/notifications", { method: "PATCH" }); if (!r.ok) throw new Error(); const data = await r.json(); setItems(data.items); setUnread(data.unread); } catch { setError("Не удалось выполнить запрос."); } }
  return <div ref={root} className="shrink-0 md:relative"><button ref={button} type="button" aria-label={`${t("Уведомления")}${unread ? `: ${unread}` : ""}`} aria-expanded={open} aria-controls="notifications-panel" className="relative grid h-11 w-11 place-items-center rounded-md hover:bg-paper" onClick={() => { setOpen(v => !v); if (!open) void load(); }}><Bell size={20} />{unread > 0 && <span className="absolute right-0 top-0 rounded-full bg-accent px-1 text-[10px] text-white">{unread > 99 ? "99+" : unread}</span>}</button>
    {open && <section id="notifications-panel" aria-label={t("Уведомления")} className="panel absolute inset-x-0 top-full z-50 mt-2 max-h-[60vh] overflow-auto rounded-lg p-4 shadow-xl md:left-auto md:right-0 md:w-[360px]"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg">{t("Уведомления")}</h2><button aria-label={t("Закрыть")} className="grid h-11 w-11 place-items-center" onClick={() => { setOpen(false); button.current?.focus(); }}><X size={18} /></button></div>{unread > 0 && <button className="mb-2 min-h-11 text-sm text-accent underline" onClick={() => void read()}>{t("Прочитать все")}</button>}{error && <p role="alert" className="text-sm text-coral-deep">{t(error)}</p>}
      {!items.length && !error && <p className="py-4 text-sm text-muted">{t("Уведомлений пока нет")}</p>}<ul className="divide-y divide-ink/10">{items.map(item => <li key={item.id} className={`py-3 text-sm ${item.read_at ? "text-muted" : "font-medium"}`}>
        {item.kind === "reward" ? <Link href="/account">{t(item.data.type === "demo_balance" ? "Бонус за вход" : item.data.key === "first_login" ? "Награда за первый вход" : "Получена награда")}{item.data.amount ? ` · +${formatMoney(Number(item.data.amount))}` : ""}</Link>
          : item.kind === "tournament" ? <Link href="/tournaments">{t("Приз турнира")}: {item.data.title} · #{item.data.place} · +{formatMoney(Number(item.data.amount))}</Link>
          : item.kind === "earn" ? <Link href="/storage">Earn: +{Number(item.data.quantity).toLocaleString(localeOf(language), { maximumSignificantDigits: 10 })} {item.data.symbol}</Link>
          : <Link href="/privacy">{t("Обновлены политики сайта")}</Link>}
        <time className="mt-1 block text-xs text-muted" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(localeOf(language))}</time></li>)}</ul></section>}
  </div>;
}
