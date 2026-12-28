"use client";
import { pick } from "@/lib/translations";
import { ContentPreview } from "@/components/ContentPreview";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageToggle } from "@/components/LanguageToggle";
import { LessonEditor } from "@/components/LessonEditor";
import { LogoutButton } from "@/components/StaffSessionControls";
import { StaffPasswordForm } from "@/components/StaffPasswordForm";
import { ModeratorManagement } from "@/components/ModeratorManagement";
import { TournamentManagement } from "@/components/TournamentManagement";
import { LearnerManagement } from "@/components/LearnerManagement";
import { staffRequest } from "@/lib/staff-request";
import { staffRoleLabels } from "@/lib/staff-roles";
import { ContactInbox } from "@/components/ContactInbox";
import { OrganizationSeats } from "./OrganizationSeats";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { EditableLesson } from "@/lib/learning";

export function StaffDashboard({ staff }: { staff: StaffUser }) {
  const { t, language } = useLanguage();
  const [lessons, setLessons] = useState<EditableLesson[]>([]);
  const [editing, setEditing] = useState<EditableLesson | "new" | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(staff.role === "support" ? "messages" : staff.role === "organizer" ? "tournaments" : "lessons");
  const load = useCallback(async () => {
    if (!["admin", "moderator"].includes(staff.role)) { setLoading(false); return; }
    try { setLessons((await staffRequest("/api/staff/lessons")).lessons); }
    catch (error) { setError(error instanceof Error ? error.message : "Не удалось загрузить уроки."); }
    finally { setLoading(false); }
  }, [staff.role]);
  useEffect(() => { void load(); }, [load]);
  return <main className="mx-auto min-h-screen max-w-7xl px-4 py-6 sm:px-6">
    <header className="panel mb-5 flex flex-wrap items-center justify-between gap-4 rounded-lg p-5"><div><h1 className="text-2xl font-semibold">{t("Кабинет управления")}</h1><p className="mt-1 text-sm text-muted">{staff.username} · {t(staffRoleLabels[staff.role])}</p></div><div className="flex flex-wrap items-center gap-3"><LanguageToggle /><Link className="text-sm text-steel underline" href="/obuchenie">{t("Обучение")}</Link><LogoutButton mode="staff" /></div></header>
    {error && <p role="alert" className="mb-4 text-coral-deep">{t(error)}</p>}
    <nav aria-label={t("Разделы управления")} className="mb-5 flex flex-wrap gap-2">{[
      { id: "lessons", label: "Уроки и тесты", roles: ["admin", "moderator"] },
      { id: "staff", label: "Создание пользователей", roles: ["admin"] },
      { id: "learners", label: "Учебные аккаунты", roles: ["admin", "moderator"] },
      { id: "organizations", label: "Организации", roles: ["admin"] },
      { id: "messages", label: "Сообщения посетителей", roles: ["admin", "support"] },
      { id: "tournaments", label: "Турниры", roles: ["admin", "organizer"] },
      { id: "settings", label: "Мой пароль", roles: ["admin", "moderator", "organizer", "support"] }
    ].filter(item => item.roles.includes(staff.role)).map(item => <button key={item.id} aria-pressed={tab === item.id} onClick={() => setTab(item.id)} className={`min-h-11 rounded px-4 ${tab === item.id ? "bg-accent/10 text-accent" : "bg-paper"}`}>{t(item.label)}</button>)}</nav>
    {tab === "settings" && <StaffPasswordForm username={staff.username} />}
    {["admin", "organizer"].includes(staff.role) && tab === "tournaments" && <TournamentManagement />}
    {staff.role === "admin" && tab === "staff" && <ModeratorManagement currentId={staff.id} />}
    {staff.role === "admin" && tab === "organizations" && <OrganizationSeats />}
    {["admin", "moderator"].includes(staff.role) && tab === "learners" && <LearnerManagement readonly={staff.role === "moderator"} />}
    {["admin", "support"].includes(staff.role) && tab === "messages" && <ContactInbox />}
    {staff.role === "admin" && <details className="mb-5 rounded-md bg-paper p-3"><summary className="cursor-pointer font-semibold">{t("Экспорт для исследования (без имён и ID аккаунтов)")}</summary><form method="POST" action="/api/staff/research-results" className="mt-3 space-y-3"><p className="text-xs text-muted">{t("Выберите только участников согласованного исследования. ID для сопоставления меняются при каждом экспорте.")}</p><label className="block text-sm">{t("ID аккаунтов участников (UUID, до 500)")}<textarea name="cohort" required maxLength={20000} rows={4} className="mt-1 w-full rounded-md border border-ink/20 bg-white p-2" /></label><label className="flex items-start gap-2 text-sm"><input type="checkbox" name="authorized" value="yes" required className="mt-1" />{t("Подтверждаю согласованность выборки и право использовать эти данные для исследования.")}</label><button className="min-h-11 rounded-md border border-ink/20 px-4 text-sm" type="submit">{t("Скачать CSV")}</button></form><a className="mt-3 inline-flex min-h-11 items-center rounded-md border border-ink/20 px-4 text-sm" href="/api/staff/learning-results">{t("Служебный экспорт CSV (с данными аккаунтов)")}</a></details>}
    {["admin", "moderator"].includes(staff.role) && tab === "lessons" && (editing ? <LessonEditor key={editing === "new" ? "new" : `${editing.id}:${editing.version}`} lesson={editing === "new" ? undefined : editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} />
      : <section className="panel rounded-lg p-5"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{t("Уроки и тесты")}</h2><button className="min-h-11 rounded-md bg-accent px-4 text-white" onClick={() => setEditing("new")}>{t("Добавить урок")}</button></div>
        {loading && <ContentPreview count={4} />}
        <div className="grid gap-3 md:grid-cols-2">{lessons.map(lesson => <article key={lesson.id} className="rounded-md border border-ink/15 p-4"><h3 className="font-semibold">{pick(lesson.content, language).title}</h3><p className="mt-1 text-sm text-muted">{t(lesson.published ? "Опубликован" : "Черновик")} · {lesson.quiz.length} {t("Вопросы для самопроверки")}</p><button className="mt-3 min-h-11 rounded-md border border-ink/20 px-3 text-sm" onClick={() => setEditing(lesson)}>{t("Редактировать")}</button></article>)}</div>
      </section>)}
  </main>;
}
