"use client";
import Link from "next/link";
import { useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { useLanguage } from "@/components/LanguageProvider";
import { usePreferences } from "@/components/PreferencesProvider";
import type { UserPreferences } from "@/lib/preferences";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
export function AccountSettings({ user, staff, initial }: { user: AppUser; staff: StaffUser | null; initial: UserPreferences }) {
  const { t } = useLanguage(), { savePreferences, pending } = usePreferences();
  const [values, setValues] = useState(initial), [notice, setNotice] = useState(""), [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setNotice(""); setError("");
    try { await savePreferences(values); setNotice("Настройки сохранены."); } catch (error) { setError(error instanceof Error ? error.message : "Не удалось сохранить настройки."); }
  }
  const fields: { name: keyof UserPreferences; title: string; options: { value: string; title: string }[] }[] = [
    { name: "currency", title: "Валюта отображения", options: ["USD", "EUR", "CNY"].map(value => ({ value, title: value })) },
    { name: "theme", title: "Тема", options: [{ value: "light", title: "Светлая" }, { value: "dark", title: "Тёмная" }] },
    { name: "date_range", title: "Период статистики", options: [{ value: "1D", title: "Сегодня" }, { value: "7D", title: "7 дней" }, { value: "30D", title: "30 дней" }, { value: "1M", title: "Текущий месяц" }] },
    { name: "refresh_interval", title: "Частота обновления экрана", options: [{ value: "1s", title: "1 с" }, { value: "5s", title: "5 с" }, { value: "15s", title: "15 с" }] }
  ];
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8"><AppHeader username={user.username} balance={user.balance} staff={staff} /><section className="panel mx-auto max-w-2xl rounded-lg p-5"><h2 className="text-2xl">{t("Настройки аккаунта")}</h2><form className="mt-5 space-y-4" onSubmit={submit}>{fields.map(field => <label key={field.name} className="block text-sm font-medium">{t(field.title)}<select disabled={pending} value={values[field.name]} onChange={event => { setValues(current => ({ ...current, [field.name]: event.target.value })); setNotice(""); }} className="mt-1 min-h-11 w-full rounded-md border border-ink/20 bg-white px-3">{field.options.map(option => <option key={option.value} value={option.value}>{t(option.title)}</option>)}</select></label>)}<p className="text-sm leading-6 text-muted">{t("Счёт и сделки ведутся в USD. Валюта меняет отображение сумм; свечной график остаётся в USD. Период применяется к графику результатов в кабинете. Частота обновления не меняет скорость рынка.")}</p>{notice && <p role="status" className="rounded bg-mint/20 p-3 text-sm">{t(notice)}</p>}{error && <p role="alert" className="text-sm text-coral-deep">{t(error)}</p>}<button disabled={pending} className="min-h-11 rounded-md bg-accent px-5 font-semibold text-white disabled:opacity-50">{t(pending ? "Сохраняем…" : "Сохранить")}</button></form><Link className="mt-4 inline-flex min-h-11 items-center text-accent underline" href="/account">{t("Личный кабинет")}</Link></section></main>;
}
