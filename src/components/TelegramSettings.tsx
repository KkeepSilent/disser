"use client";
import { useEffect, useState } from "react";
import { TelegramLogo } from "./TelegramLogo";
import { useLanguage } from "./LanguageProvider";

export function TelegramSettings() {
  const { t } = useLanguage();
  const [canRetry, setCanRetry] = useState(false);
  const [linked, setLinked] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/account/telegram", { signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setCanRetry(response.status >= 500 || response.status === 429);
        setNotice(data.error || "Не удалось выполнить запрос. Повторите позже.");
        return;
      }
      setLinked(data.linked);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setCanRetry(true);
      setNotice("Не удалось выполнить запрос. Повторите позже.");
    });
    return () => controller.abort();
  }, [attempt]);
  async function submit(method: "POST" | "DELETE") {
    setBusy(true);
    setNotice("");
    try {
      const res = await fetch("/api/account/telegram", {
        method, headers: { "Content-Type": "application/json" },
        body: method === "DELETE" ? undefined : JSON.stringify({ code: code.trim() })
      });
      const data = await res.json();
      if (!res.ok) { setNotice(data.error || "Не удалось выполнить запрос. Повторите позже."); return; }
      setLinked(data.linked);
      setCode("");
    } catch { setNotice("Не удалось выполнить запрос. Повторите позже."); }
    finally { setBusy(false); }
  }
  const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
  return <section id="telegram" className="mt-5 space-y-3 rounded-lg bg-paper p-4">
    <h3 className="flex items-center gap-2 text-lg font-semibold">
      <TelegramLogo size={28} />
      {linked ? t("Telegram привязан") : "Telegram"}
    </h3>
    {linked === null && (notice
      ? canRetry && <button type="button" className="text-accent underline" onClick={() => { setNotice(""); setAttempt(value => value + 1); }}>{t("Повторить проверку")}</button>
      : <p role="status">{t("Проверяем привязку…")}</p>)}
    {linked === false && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void submit("POST"); }}>
      <p className="text-sm">{t("Отправьте команду /link боту MarketLab в Telegram и введите полученный код.")}</p>
      {bot && <a className="text-accent underline" href={`https://t.me/${bot}?start=link`}>{t("Открыть бота")}</a>}
      <label className="block">{t("Код из команды /link")}
        <input className="mt-1 block w-full rounded border p-2" value={code} required maxLength={12} autoComplete="one-time-code" disabled={busy} onChange={event => { setCode(event.target.value); setNotice(""); }} />
      </label><button className="min-h-11 rounded-md bg-accent px-5 font-semibold text-white disabled:opacity-50" disabled={busy}>{t("Привязать аккаунт")}</button></form>}
    {linked && (
      <button type="button" disabled={busy} onClick={() => void submit("DELETE")}
        className="min-h-11 rounded-md border border-coral-deep px-4 font-semibold text-coral-deep disabled:opacity-50">
        {t("Отвязать Telegram")}
      </button>
    )}
    {notice && <p role="status">{t(notice)}</p>}
  </section>;
}
