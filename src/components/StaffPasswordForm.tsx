"use client";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";

export function StaffPasswordForm({ username }: { username: string }) {
  const { t } = useLanguage();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || saved) return;
    setError("");
    if (newPassword !== confirmPassword) { setError("Пароли не совпадают."); return; }
    if (new Set(newPassword).size < 6) { setError("Пароль: 14–128 символов, минимум 6 разных."); return; }
    setPending(true);
    try {
      const response = await fetch("/api/staff/password", {
        method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }), signal: AbortSignal.timeout(20000)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword(""); setSaved(true);
    } catch (error) { setError(error instanceof Error && error.name !== "TimeoutError" ? error.message : "Не удалось подтвердить смену пароля. Попробуйте войти с новым паролем."); }
    finally { setPending(false); }
  }
  return <details className="panel mb-5 rounded-lg p-5"><summary className="cursor-pointer font-bold">{t("Сменить мой пароль")}</summary>
    {saved ? <div className="mt-4 space-y-3"><p role="status">{t("Пароль сохранён в базе. Все служебные сессии завершены. Войдите с новым паролем.")}</p><a className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-white" href="/admin/login">{t("Войти")}</a></div>
      : <form onSubmit={submit} className="mt-4 space-y-3">
        <p className="text-sm text-muted">{t("Пароль меняется для этого аккаунта на всех сайтах, подключённых к той же базе. После сохранения потребуется войти заново.")}</p>
        <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
        <fieldset disabled={pending} className="grid gap-3 md:grid-cols-3">
          <label className="text-sm">{t("Текущий пароль")}<input className="mt-1 block h-11 w-full rounded-md border border-ink/20 px-3" type="password" name="currentPassword" autoComplete="current-password" required maxLength={128} value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} /></label>
          <label className="text-sm">{t("Новый пароль")}<input className="mt-1 block h-11 w-full rounded-md border border-ink/20 px-3" type="password" name="newPassword" autoComplete="new-password" required minLength={14} maxLength={128} value={newPassword} onChange={e => setNewPassword(e.target.value)} /></label>
          <label className="text-sm">{t("Повторите новый пароль")}<input className="mt-1 block h-11 w-full rounded-md border border-ink/20 px-3" type="password" name="confirmPassword" autoComplete="new-password" required minLength={14} maxLength={128} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} /></label>
        </fieldset>
        <p className="text-xs text-muted">{t("Пароль: 14–128 символов, минимум 6 разных.")}</p>
        {error && <p role="alert" className="text-sm text-coral-deep">{t(error)}</p>}
        <button disabled={pending} className="min-h-11 rounded-md bg-accent px-4 text-white disabled:opacity-50">{t(pending ? "Сохраняем…" : "Сохранить новый пароль")}</button>
      </form>}
  </details>;
}
