"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageToggle } from "@/components/LanguageToggle";

export function EmailConfirmation({ linkResult = false }: { linkResult?: boolean }) {
  const { t } = useLanguage();
  const [email, setEmail] = useState(""), [code, setCode] = useState(""), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    // The default Supabase confirmation link may redirect with Auth tokens in the fragment.
    // We never persist or use these tokens; app sessions are issued server-side at login.
    if (linkResult && window.location.hash) window.history.replaceState(null, "", window.location.pathname);
  }, [linkResult]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (pending) return;
    setPending(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code }), signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось подтвердить email. Проверьте код или запросите новый.");
      window.location.replace("/");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос. Повторите позже."); setPending(false); }
  }
  async function resend() {
    if (pending) return; setPending(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/auth/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }), signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось выполнить запрос. Повторите позже.");
      setNotice("Письмо отправлено повторно. Проверьте также папку «Спам».");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос. Повторите позже."); }
    finally { setPending(false); }
  }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-8"><section className="panel rounded-lg p-6 space-y-4">
    <header className="flex items-center justify-between gap-3"><h1 className="text-2xl">{t("Подтвердить email")}</h1><LanguageToggle /></header>
    <p className="text-sm leading-6 text-muted">{t(linkResult ? "Если ссылка подтвердила адрес, войдите по email и паролю. Если ссылка истекла, запросите новое письмо." : "Введите email и код из письма подтверждения.")}</p>
    {linkResult ? <Link href="/login" className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-white">{t("Войти")}</Link> : <>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">Email<input name="email" type="email" autoComplete="email" required maxLength={254} disabled={pending} value={email} onChange={event => setEmail(event.target.value)} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
        <label className="block text-sm font-medium">{t("Код из письма")}<input name="code" autoComplete="one-time-code" inputMode="numeric" required minLength={6} maxLength={8} pattern="[0-9]{6,8}" disabled={pending} value={code} onChange={event => setCode(event.target.value)} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
        <button disabled={pending} className="min-h-11 w-full rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-50">{t(pending ? "Проверяем…" : "Подтвердить email")}</button>
      </form>
      <button type="button" onClick={resend} disabled={pending || !email} className="min-h-11 text-sm text-accent underline disabled:opacity-50">{t("Отправить письмо ещё раз")}</button>
    </>}
    {error && <p role="alert" className="rounded-md bg-coral/10 p-3 text-sm text-coral-deep">{t(error)}</p>}
    {notice && <p role="status" className="text-sm text-steel">{t(notice)}</p>}
    <Link href={linkResult ? "/auth/confirm" : "/login"} className="inline-flex min-h-11 items-center text-sm text-accent underline">{t(linkResult ? "Ввести код из письма" : "Уже есть аккаунт? Войти")}</Link>
  </section></main>;
}
