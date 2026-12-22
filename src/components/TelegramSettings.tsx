"use client";
import { useEffect, useState } from "react";
import { storageAssets } from "@/lib/storage";
import { useLanguage } from "./LanguageProvider";

const defaults = { weekly: false, alerts: false, tournaments: false, tracked: [] as string[] };
export function TelegramSettings() {
  const { language } = useLanguage();
  const en = language === "en";
  const [linked, setLinked] = useState<boolean | null>(null);
  const [preferences, setPreferences] = useState(defaults);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/account/telegram", { signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setLinked(data.linked);
      if (data.linked) setPreferences(data);
    }).catch(error => { if (!controller.signal.aborted) setNotice(error.message); });
    return () => controller.abort();
  }, []);
  async function submit(method: "POST" | "PATCH" | "DELETE") {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/account/telegram", {
        method, headers: { "Content-Type": "application/json" },
        body: method === "DELETE" ? undefined : JSON.stringify(method === "POST" ? { code: code.trim() } : preferences)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setLinked(data.linked);
      if (method !== "PATCH") { setPreferences(defaults); setCode(""); }
      if (method === "PATCH") setNotice(en ? "Saved." : "Сохранено.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Telegram"); }
    finally { setBusy(false); }
  }
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  return <section className="mt-6 space-y-3"><h3>Telegram</h3>
    {linked === false && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void submit("POST"); }}>
      {bot && <a className="text-accent underline" href={`https://t.me/${bot}?start=link`}>{en ? "Open bot" : "Открыть бота"}</a>}
      <label className="block">{en ? "Code from /link" : "Код из команды /link"}
        <input className="ml-2 rounded border p-2" value={code} required maxLength={12} autoComplete="one-time-code" onChange={event => setCode(event.target.value)} />
      </label><button disabled={busy}>{en ? "Link account" : "Привязать аккаунт"}</button></form>}
    {linked && <fieldset disabled={busy} className="space-y-2">
      {([["weekly", en ? "Weekly summary" : "Еженедельная сводка"], ["alerts", en ? "Price alerts" : "Изменения цен"], ["tournaments", en ? "Tournament announcements" : "Анонсы турниров"]] as const).map(([key,title]) =>
        <label key={key} className="block"><input type="checkbox" checked={preferences[key]} onChange={e => setPreferences({ ...preferences, [key]: e.target.checked })} /> {title}</label>)}
      <fieldset className="flex flex-wrap gap-3"><legend>{en ? "Watchlist" : "Отслеживаемые активы"}</legend>
        {storageAssets.map(({symbol}) => <label key={symbol}><input type="checkbox" checked={preferences.tracked.includes(symbol)}
          onChange={e => setPreferences({ ...preferences, tracked: e.target.checked ? [...preferences.tracked, symbol] : preferences.tracked.filter(s => s !== symbol) })}/> {symbol}</label>)}</fieldset>
      <div className="flex gap-4"><button onClick={() => submit("PATCH")}>{en ? "Save" : "Сохранить"}</button>
        <button onClick={() => submit("DELETE")}>{en ? "Unlink Telegram" : "Отвязать Telegram"}</button></div>
    </fieldset>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
