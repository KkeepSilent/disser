"use client";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
export function ChangePassword() {
  const { t } = useLanguage();
  const [mode, setMode] = useState("password"), [currentPassword, setCurrent] = useState(""), [newPassword, setNew] = useState(""), [confirmPassword, setConfirm] = useState(""), [code, setCode] = useState("");
  const [pending, setPending] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState(false);
  async function submit(action = "change") {
    if (pending) return; setPending(true); setError("");
    try { const r = await fetch("/api/account/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, mode, currentPassword, newPassword, confirmPassword, code }), signal: AbortSignal.timeout(25000) }); const data = await r.json(); if (!r.ok) throw new Error(data.error); if (action === "code") setSent(true); else window.location.assign("/login?password_changed=1"); }
    catch (e) { setError(e instanceof Error ? e.message : "Не удалось выполнить запрос."); } finally { setPending(false); }
  }
  const inputClass = "mt-1 min-h-11 w-full rounded-md border border-ink/20 px-3";
  return <section className="mt-6 border-t border-ink/10 pt-5"><h3 className="text-xl">{t("Изменить пароль")}</h3><form className="mt-4 space-y-4" onSubmit={e => { e.preventDefault(); void submit(); }}>
    <select aria-label={t("Подтверждение смены пароля")} value={mode} disabled={pending} onChange={e => { setMode(e.target.value); setError(""); }} className={inputClass}><option value="password">{t("Текущий пароль")}</option><option value="email">{t("Код из письма")}</option></select>
    {mode === "password" ? <label className="block text-sm">{t("Текущий пароль")}<input type="password" autoComplete="current-password" required maxLength={72} value={currentPassword} onChange={e => setCurrent(e.target.value)} disabled={pending} className={inputClass} /></label> : <div className="space-y-3"><button type="button" disabled={pending || sent} className="min-h-11 rounded border border-ink/20 px-4 disabled:opacity-40" onClick={() => void submit("code")}>{t(sent ? "Код отправлен" : "Получить код")}</button><label className="block text-sm">{t("Код из письма")}<input autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]{6,10}" value={code} onChange={e => setCode(e.target.value)} disabled={pending} className={inputClass} /></label></div>}
    <label className="block text-sm">{t("Новый пароль")}<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} pattern="[!-~]{8,72}" value={newPassword} onChange={e => setNew(e.target.value)} disabled={pending} className={inputClass} /></label>
    <label className="block text-sm">{t("Повторите пароль")}<input type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={confirmPassword} onChange={e => setConfirm(e.target.value)} disabled={pending} className={inputClass} /></label>
    {error && <p role="alert" className="text-sm text-coral-deep">{t(error)}</p>}<button disabled={pending} className="min-h-11 rounded bg-accent px-5 font-semibold text-white disabled:opacity-40">{t(pending ? "Сохраняем…" : "Изменить пароль")}</button>
  </form></section>;
}
