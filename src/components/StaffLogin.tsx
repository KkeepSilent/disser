"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageToggle } from "@/components/LanguageToggle";

export function StaffLogin() {
  const { t } = useLanguage();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch("/api/staff/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setPassword(""); router.replace("/admin"); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось войти."); setPending(false); }
  }
  return <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-8"><section className="panel rounded-lg p-6">
    <div className="mb-5 flex items-center justify-between gap-3"><h1 className="text-xl font-bold">{t("Кабинет управления")}</h1><LanguageToggle /></div>
    <p className="mb-5 text-sm text-muted">{t("Вход для администратора и модераторов.")}</p>
    <form onSubmit={submit} className="space-y-4">
      <label className="block text-sm font-medium">{t("Логин")}<input autoComplete="username" required minLength={3} maxLength={32} value={username} onChange={e => setUsername(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
      <label className="block text-sm font-medium">{t("Пароль")}<input type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={e => setPassword(e.target.value)} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label>
      {error && <p role="alert" className="text-sm text-coral-deep">{t(error)}</p>}
      <button disabled={pending} className="h-11 w-full rounded-md bg-accent font-semibold text-white disabled:opacity-50">{t(pending ? "Проверяем…" : "Войти")}</button>
    </form><Link href="/" className="mt-5 inline-block text-sm text-steel underline">{t("Назад к симулятору")}</Link>
  </section></main>;
}
