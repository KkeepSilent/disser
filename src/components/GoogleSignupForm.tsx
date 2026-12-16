"use client";
import Link from "next/link";
import { useState } from "react";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";
import { usernameInput } from "@/lib/registration";

export function GoogleSignupForm({ email }: { email: string }) {
  const { t, formatMoney } = useLanguage();
  const [username, setUsername] = useState(""), [pending, setPending] = useState(false), [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (pending) return; setError("");
    try { usernameInput(username); } catch (error) { setError(error instanceof Error ? error.message : "Проверьте данные регистрации."); return; }
    setPending(true);
    try {
      const response = await fetch("/api/auth/google/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username }), signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось создать аккаунт.");
      window.location.replace("/");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось создать аккаунт."); setPending(false); }
  }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-8"><section className="panel rounded-lg p-6 space-y-4">
    <header className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase text-steel">TradeMind Education</p><h1 className="mt-1 text-2xl">{t("Завершить регистрацию")}</h1></div><LanguageToggle /></header>
    <p className="text-sm leading-6 text-muted">{t("Почта подтверждена через Google. Придумайте логин для своего учебного аккаунта.")}</p>
    <div className="rounded-md bg-paper px-3 py-2"><span className="text-xs text-muted">Email · {t("Подтверждён")}</span><p className="break-all font-medium">{email}</p></div>
    <p className="text-sm text-muted">{t("Стартовый виртуальный баланс")}: {formatMoney(25000)}.</p>
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">{t("Логин")}<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={6} maxLength={32} pattern={"[A-Za-z0-9_\\-]{6,32}"} value={username} disabled={pending} onChange={event => setUsername(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={`google-username-hint${error ? " google-signup-error" : ""}`} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
      <p id="google-username-hint" className="text-xs leading-5 text-muted">{t("Логин: 6–32 символа — латинские буквы, цифры, дефис или подчёркивание.")}</p>
      <p className="text-xs leading-6 text-muted">{t("Перед регистрацией ознакомьтесь с документами")}: <Link className="text-accent underline" href="/terms">{t("Условия использования")}</Link>, <Link className="text-accent underline" href="/privacy">{t("Политика данных")}</Link>.</p>
      {error && <p id="google-signup-error" role="alert" className="rounded-md bg-coral/10 p-3 text-sm text-coral-deep">{t(error)}</p>}
      <button disabled={pending} className="min-h-11 w-full rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-50">{t(pending ? "Создаём аккаунт…" : "Создать аккаунт")}</button>
    </form>
    <p className="text-xs leading-5 text-muted">{t("В следующий раз используйте кнопку «Войти через Google».")}</p>
    <Link href="/login" className="inline-flex min-h-11 items-center text-sm text-accent underline">{t("Вернуться ко входу")}</Link>
  </section></main>;
}
