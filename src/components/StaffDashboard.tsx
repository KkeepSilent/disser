"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageToggle } from "@/components/LanguageToggle";
import { LessonEditor } from "@/components/LessonEditor";
import { LogoutButton } from "@/components/StaffSessionControls";
import { StaffPasswordForm } from "@/components/StaffPasswordForm";
import { ContactInbox } from "@/components/ContactInbox";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { EditableLesson } from "@/lib/learning";

export async function staffRequest(url: string, method = "GET", body?: unknown) {
  const response = await fetch(url, { method, cache: "no-store", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export function StaffDashboard({ staff }: { staff: StaffUser }) {
  const { t, language } = useLanguage();
  const [lessons, setLessons] = useState<EditableLesson[]>([]);
  const [editing, setEditing] = useState<EditableLesson | "new" | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    try { setLessons((await staffRequest("/api/staff/lessons")).lessons); }
    catch (error) { setError(error instanceof Error ? error.message : "Не удалось загрузить уроки."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 sm:px-6">
    <header className="panel mb-5 flex flex-wrap items-center justify-between gap-4 rounded-lg p-5"><div><h1 className="text-2xl font-semibold">{t("Кабинет управления")}</h1><p className="mt-1 text-sm text-muted">{staff.username} · {t(staff.role === "admin" ? "Администратор" : "Модератор")}</p></div><div className="flex flex-wrap items-center gap-3"><LanguageToggle /><Link className="text-sm text-steel underline" href="/obuchenie">{t("Обучение")}</Link><LogoutButton mode="staff" /></div></header>
    {error && <p role="alert" className="mb-4 text-coral-deep">{t(error)}</p>}
    <StaffPasswordForm username={staff.username} />
    {staff.role === "admin" && <ModeratorManagement currentId={staff.id} />}
    {staff.role === "admin" && <ContactInbox />}
    {staff.role === "admin" && <a className="mb-5 inline-flex min-h-11 items-center rounded-md border border-ink/20 px-4 text-sm" href="/api/staff/learning-results">{t("Экспортировать результаты обучения CSV")}</a>}
    {editing ? <LessonEditor key={editing === "new" ? "new" : `${editing.id}:${editing.version}`} lesson={editing === "new" ? undefined : editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
      : <section className="panel rounded-lg p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t("Уроки и тесты")}</h2><button className="min-h-11 rounded-md bg-accent px-4 text-white" onClick={() => setEditing("new")}>{t("Добавить урок")}</button></div>
        {loading && <p role="status">{t("Загружаем уроки…")}</p>}
        <div className="grid gap-3 md:grid-cols-2">{lessons.map(lesson => <article key={lesson.id} className="rounded-md border border-ink/15 p-4"><h3 className="font-semibold">{lesson.content[language].title}</h3><p className="mt-1 text-sm text-muted">{t(lesson.published ? "Опубликован" : "Черновик")} · {lesson.quiz.length} {t("Вопросы для самопроверки")}</p><button className="mt-3 min-h-11 rounded-md border border-ink/20 px-3 text-sm" onClick={() => setEditing(lesson)}>{t("Редактировать")}</button></article>)}</div>
      </section>}
  </main>;
}

function ModeratorManagement({ currentId }: { currentId: string }) {
  const { t } = useLanguage();
  const [accounts, setAccounts] = useState<(StaffUser & { disabled: boolean })[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => { try { setAccounts((await staffRequest("/api/staff/accounts")).accounts); } catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  async function create(event: React.FormEvent) {
    event.preventDefault(); if (pending) return;
    setPending(true); setError("");
    try { await staffRequest("/api/staff/accounts", "POST", { username, password, role: "moderator" }); setUsername(""); setPassword(""); await refresh(); }
    catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); }
    finally { setPending(false); }
  }
  async function toggle(account: StaffUser & { disabled: boolean }) {
    setPending(true); setError("");
    try { await staffRequest(`/api/staff/accounts/${account.id}`, "PATCH", { disabled: !account.disabled }); await refresh(); }
    catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); }
    finally { setPending(false); }
  }
  return <details className="panel mb-5 rounded-lg p-5"><summary className="cursor-pointer font-bold">{t("Управление модераторами")}</summary><div className="mt-4 space-y-4">
    <p className="text-sm text-muted">{t("Модераторы могут создавать и редактировать уроки, но не управлять сотрудниками.")}</p>
    <form onSubmit={create} className="flex flex-wrap items-end gap-3"><label className="text-sm">{t("Логин")}<input required pattern="[a-z0-9_-]{3,32}" value={username} onChange={e => setUsername(e.target.value)} className="mt-1 block h-11 rounded-md border border-ink/20 px-3" /></label><label className="text-sm">{t("Пароль")}<input required type="password" autoComplete="new-password" minLength={14} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} className="mt-1 block h-11 rounded-md border border-ink/20 px-3" /></label><button disabled={pending} className="h-11 rounded-md bg-accent px-4 text-white disabled:opacity-50">{t("Создать модератора")}</button></form>
    <p className="text-xs text-muted">{t("Пароль: 14–128 символов, минимум 6 разных.")}</p>
    {error && <p role="alert" className="text-sm text-coral-deep">{t(error)}</p>}
    <ul className="space-y-2">{accounts.filter(a => a.id !== currentId).map(account => <li key={account.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ink/15 p-3"><span>{account.username} · {t(account.disabled ? "Отключён" : "Активен")}</span><button disabled={pending} className="min-h-11 rounded-md border border-ink/20 px-3" onClick={() => void toggle(account)}>{t(account.disabled ? "Включить" : "Отключить")}</button></li>)}</ul>
  </div></details>;
}
