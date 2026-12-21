"use client";
import { pick } from "@/lib/translations";
import Link from "next/link";
import { useEffect, useState } from "react";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";
import { registrationInput } from "@/lib/registration";
import { GoogleLoginButton } from "@/components/GoogleLoginButton";

export function SignupForm() {
  const { t, language, formatMoney } = useLanguage();
  const [username, setUsername] = useState(""), [password, setPassword] = useState(""), [confirmation, setConfirmation] = useState("");
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const [website, setWebsite] = useState("");
  const [email, setEmail] = useState(""), [code, setCode] = useState("");
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false), [resendWait, setResendWait] = useState(0), [notice, setNotice] = useState("");
  useEffect(() => {
    if (!awaitingConfirmation) return;
    const timer = setInterval(() => setResendWait(value => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [awaitingConfirmation]);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (pending) return;
    const body = { username, email, password, password_confirmation: confirmation, website };
    setError("");
    try { registrationInput(body); } catch (error) { setError(error instanceof Error ? error.message : "Проверьте данные регистрации."); return; }
    setPending(true);
    try {
      const response = await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось создать аккаунт.");
      setPassword(""); setConfirmation(""); setAwaitingConfirmation(true); setResendWait(60); setPending(false);
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось создать аккаунт."); setPending(false); }
  }
  async function confirmEmail(event: React.FormEvent) {
    event.preventDefault(); if (pending) return;
    setPending(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/auth/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, code }), signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось подтвердить email. Проверьте код или запросите новый.");
      setCode(""); window.location.replace("/");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос. Повторите позже."); setPending(false); }
  }
  async function resend() {
    if (pending || resendWait > 0) return;
    setPending(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/auth/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }), signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось выполнить запрос. Повторите позже.");
      setResendWait(60); setNotice("Письмо отправлено повторно. Проверьте также папку «Спам».");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос. Повторите позже."); }
    finally { setPending(false); }
  }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-8"><section className="panel rounded-lg p-6">
    <header className="mb-4 flex items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase text-steel">TradeMind Education</p><h1 className="mt-1 text-2xl">{t("Регистрация")}</h1></div><LanguageToggle /></header>
    <p className="mb-5 text-sm leading-6 text-muted">{pick({ ru: "Создайте личный учебный аккаунт: ваш баланс, сделки и прогресс будут отдельными.", kk: "Жеке оқу аккаунтын құрыңыз: балансыңыз, мәмілелеріңіз және барысыңыз бөлек сақталады.", en: "Create a personal learning account with your own balance, trades and progress." }, language)} {t("Стартовый виртуальный баланс")}: {formatMoney(25000)}.</p>
    {!awaitingConfirmation && <div className="mb-5"><GoogleLoginButton disabled={pending} /><div className="mt-4 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-ink/10" />{t("или")}<span className="h-px flex-1 bg-ink/10" /></div></div>}
    {awaitingConfirmation ? <div className="space-y-4">
      <p className="text-sm leading-6">{t("Подтвердите email перед входом.")} <strong className="break-all">{email}</strong>. {t("Введите код из письма или перейдите по ссылке подтверждения и войдите.")}</p>
      <form onSubmit={confirmEmail} className="space-y-4">
        <label className="block text-sm font-medium">{t("Код из письма")}<input name="code" autoComplete="one-time-code" inputMode="numeric" required minLength={6} maxLength={8} pattern="[0-9]{6,8}" value={code} onChange={event => setCode(event.target.value)} disabled={pending} aria-describedby={error ? "signup-error" : undefined} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
        <button disabled={pending} className="min-h-11 w-full rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-50">{t(pending ? "Проверяем…" : "Подтвердить email")}</button>
      </form>
      <button type="button" onClick={resend} disabled={pending || resendWait > 0} className="min-h-11 w-full rounded-md border border-accent/30 px-3 text-sm text-accent disabled:opacity-50">{t("Отправить письмо ещё раз")}{resendWait > 0 ? ` (${resendWait})` : ""}</button>
      <button type="button" disabled={pending} onClick={() => { setAwaitingConfirmation(false); setCode(""); setError(""); setNotice(""); }} className="min-h-11 text-sm text-accent underline">{t("Изменить данные регистрации")}</button>
    </div> : <form onSubmit={submit} className="space-y-4">
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={event => setWebsite(event.target.value)} /></label></div>
      <label className="block text-sm font-medium">{t("Логин")}<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={6} maxLength={32} pattern={"[A-Za-z0-9_\\-]{6,32}"} title={t("Логин: 6–32 символа — латинские буквы, цифры, дефис или подчёркивание.")} disabled={pending} value={username} onChange={event => setUsername(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={`signup-username-hint${error ? " signup-error" : ""}`} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
      <p id="signup-username-hint" className="text-xs leading-5 text-muted">{t("Логин: 6–32 символа — латинские буквы, цифры, дефис или подчёркивание.")}</p>
      <label className="block text-sm font-medium">Email<input name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} disabled={pending} aria-invalid={Boolean(error)} aria-describedby="signup-email-hint" className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
      <p id="signup-email-hint" className="text-xs leading-5 text-muted">{t("Подтвердите email по письму. Затем можно входить по логину или email с паролем сайта.")}</p>
      <label className="block text-sm font-medium">{t("Пароль")}<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} pattern={"[\\x21-\\x7E]{8,72}"} title={t("Пароль: 8–72 символа — латинские буквы, цифры и знаки, без пробелов.")} disabled={pending} value={password} onChange={event => setPassword(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={`signup-password-hint${error ? " signup-error" : ""}`} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
      <p id="signup-password-hint" className="text-xs leading-5 text-muted">{t("Пароль: 8–72 символа — латинские буквы, цифры и знаки, без пробелов.")}</p>
      <label className="block text-sm font-medium">{t("Повторите пароль")}<input name="password_confirmation" type="password" autoComplete="new-password" required maxLength={72} disabled={pending} value={confirmation} onChange={event => setConfirmation(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? "signup-error" : undefined} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
      <p className="text-xs leading-6 text-muted">{t("Перед регистрацией ознакомьтесь с документами")}: <Link className="text-accent underline" href="/terms">{t("Условия использования")}</Link>, <Link className="text-accent underline" href="/privacy">{t("Политика данных")}</Link>.</p>
      <button disabled={pending} className="min-h-11 w-full rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-50">{t(pending ? "Создаём аккаунт…" : "Создать аккаунт")}</button>
    </form>}
    {error && <p id="signup-error" role="alert" className="mt-4 rounded-md bg-coral/10 p-3 text-sm text-coral-deep">{t(error)}</p>}
    {notice && <p role="status" className="mt-4 text-sm text-steel">{t(notice)}</p>}
    <Link href="/login" className="mt-5 inline-flex min-h-11 items-center text-sm text-accent underline">{t("Уже есть аккаунт? Войти")}</Link>
  </section></main>;
}
