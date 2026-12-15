"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { oauthErrorMessage } from "@/lib/oauth-errors";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";

export function LoginForm() {
  const { t } = useLanguage();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    // /api/auth/google/callback returns here with ?auth_error=<code> if Google sign-in failed.
    const message = oauthErrorMessage(new URLSearchParams(window.location.search).get("auth_error"));
    if (message) { setError(message); window.history.replaceState(null, "", window.location.pathname); }
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }), signal: AbortSignal.timeout(15000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось войти.");
      setPassword(""); window.location.replace("/");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось войти."); setPending(false); }
  }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-8"><section className="panel rounded-lg p-6">
    <div className="mb-5 flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase text-steel">TradeMind Education</p><h1 className="mt-1 text-2xl font-semibold">{t("Вход в симулятор")}</h1></div><LanguageToggle /></div>
    <p className="mb-5 text-sm text-muted">{t("Введите логин или подтверждённый email и пароль, заданный при регистрации на сайте.")}</p>
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">{t("Логин или email")}<input name="identifier" aria-invalid={Boolean(error)} aria-describedby={error ? "login-error" : undefined} autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={2} maxLength={254} disabled={pending} value={username} onChange={event => setUsername(event.target.value)} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3 disabled:bg-paper" /></label>
      <label className="block text-sm font-medium">{t("Пароль")}<input aria-invalid={Boolean(error)} aria-describedby={error ? "login-error" : undefined} type="password" autoComplete="current-password" required maxLength={72} disabled={pending} value={password} onChange={event => setPassword(event.target.value)} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3 disabled:bg-paper" /></label>
      {error && <p id="login-error" role="alert" className="rounded-md bg-coral/10 p-3 text-sm text-coral-deep">{t(error)}</p>}
      <button disabled={pending} className="h-11 w-full rounded-md bg-accent font-semibold text-white disabled:opacity-50">{t(pending ? "Проверяем…" : "Войти")}</button>
    </form>
    <div className="my-4 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-ink/15" />{t("или")}<span className="h-px flex-1 bg-ink/15" /></div>
    <GoogleSignInButton />
    <p className="mt-3 text-xs leading-5 text-muted">{t("Пароль сайта может отличаться от пароля вашей почты. Пароль Gmail и пароль приложения SMTP здесь не используются.")}</p>
    <Link href="/auth/confirm" className="mt-3 inline-flex min-h-11 items-center text-sm text-accent underline">{t("Подтвердить email")}</Link>
    <Link href="/auth/signup" className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-md border border-accent/30 px-4 font-semibold text-accent">{t("Создать аккаунт")}</Link>
    <Link href="/demo" className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-md border border-accent/30 px-4 font-semibold text-accent">{t("Попробовать без регистрации")}</Link>
    <div className="mt-5 flex flex-wrap justify-between gap-3 text-sm text-steel"><Link className="underline" href="/obuchenie">{t("Обучение")}</Link><Link className="underline" href="/admin/login">{t("Кабинет управления")}</Link></div>
  </section></main>;
}
