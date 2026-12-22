"use client";
import { localeOf } from "@/lib/translations";
import { Bell, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { rewardCatalog } from "@/lib/account";
import { useLanguage } from "@/components/LanguageProvider";
type Item = { id: string; kind: string; data: { key?: string; type?: string; title?: string; amount?: number; symbol?: string; quantity?: number; place?: number }; created_at: string; read_at: string | null };
export function NotificationBell() {
  const { t, formatMoney, language } = useLanguage();
  const [open, setOpen] = useState(false), [items, setItems] = useState<Item[]>([]), [unread, setUnread] = useState(0), [error, setError] = useState("");
  const root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const revision = useRef(0);

  const request = useCallback(async (markRead = false, id?: string) => {
    if (writing.current) return false;
    const version = ++revision.current;
    if (markRead) { writing.current = true; setBusy(true); }
    try {
      const response = await fetch(id ? "/api/notifications?id=" + encodeURIComponent(id) : "/api/notifications", {
        method: markRead ? "PATCH" : "GET", cache: "no-store", signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (version !== revision.current) return false;
      setItems(data.items);
      setUnread(data.unread);
      setLoaded(true);
      setError("");
      return true;
    } catch {
      if (version === revision.current) setError(markRead ? "Не удалось выполнить запрос." : "Не удалось загрузить уведомления.");
      return false;
    } finally {
      if (markRead) { writing.current = false; setBusy(false); }
    }
  }, []);
  useEffect(() => {
    void request();
    const timer = setInterval(() => { if (!document.hidden) void request(); }, 60000);
    return () => clearInterval(timer);
  }, [request]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", outside); document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);
  async function visit(item: Item, url: string) {
    if (writing.current) return;
    if (!item.read_at && !await request(true, item.id)) return;
    setOpen(false);
    router.push(url);
  }
  return <div ref={root} className="shrink-0 md:relative"><button ref={button} type="button" aria-label={`${t("Уведомления")}${unread ? `: ${unread}` : ""}`} aria-expanded={open} aria-controls="notifications-panel" className="relative grid h-11 w-11 place-items-center rounded-md hover:bg-paper" onClick={() => { setOpen(v => !v); if (!open && (loaded || error)) void request(); }}><Bell size={20} />{unread > 0 && <span className="absolute right-0 top-0 rounded-full bg-accent px-1 text-[10px] text-white">{unread > 99 ? "99+" : unread}</span>}</button>
    {open && <section id="notifications-panel" aria-label={t("Уведомления")} className="panel absolute inset-x-0 top-full z-50 mt-2 max-h-[60vh] overflow-auto rounded-lg p-4 shadow-xl md:left-auto md:right-0 md:w-[360px]"><div className="mb-3 flex items-center justify-between"><h2 className="text-lg">{t("Уведомления")}</h2><button aria-label={t("Закрыть")} className="grid h-11 w-11 place-items-center" onClick={() => { setOpen(false); button.current?.focus(); }}><X size={18} /></button></div>{unread > 0 && <button className="mb-2 min-h-11 text-sm text-accent underline" disabled={busy} onClick={() => void request(true)}>{t("Прочитать все")}</button>}{error && <p role="alert" className="text-sm text-coral-deep">{t(error)}</p>}
      {!loaded && !error && <p role="status" className="py-4 text-sm text-muted">{t("Загрузка…")}</p>}
      {loaded && !items.length && !error && <p className="py-4 text-sm text-muted">{t("Уведомлений пока нет")}</p>}<ul className="divide-y divide-ink/10">{items.map(item => {
        const url = item.kind === "reward" ? "/account" : item.kind === "tournament" ? "/tournaments" : item.kind === "earn" ? "/storage" : "/privacy";
        const reward = rewardCatalog.find(entry => entry.id === item.data.key);
        return <li key={item.id} className={item.read_at ? "text-sm text-muted" : "text-sm font-medium"}>
          <Link href={url} className="block py-3" aria-busy={busy} onNavigate={event => {
            event.preventDefault();
            void visit(item, url);
          }}>
            {item.kind === "reward" ? <>{t("Получена награда")}{reward && <> · {t(reward.title)}</>}{item.data.amount && !reward ? " · +" + formatMoney(Number(item.data.amount)) : ""}</>
              : item.kind === "tournament" ? <>{t("Приз турнира")}: {item.data.title} · #{item.data.place} · +{formatMoney(Number(item.data.amount))}</>
              : item.kind === "earn" ? <>Earn: +{Number(item.data.quantity).toLocaleString(localeOf(language), { maximumSignificantDigits: 10 })} {item.data.symbol}</>
              : t("Обновлены политики сайта")}
            <time className="mt-1 block text-xs text-muted" dateTime={item.created_at}>{new Date(item.created_at).toLocaleString(localeOf(language))}</time>
          </Link>
        </li>;
      })}</ul></section>}
  </div>;
}
