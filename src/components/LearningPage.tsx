"use client";
import { AppHeader } from "@/components/AppHeader";
import { GettingStarted } from "@/components/GettingStarted";
import { LessonList } from "@/components/LessonList";
import Link from "next/link";
import { useLanguage } from "./LanguageProvider";
import { ClassAssignments } from "./ClassAssignments";
import { ClassSummaryList } from "./ClassSummaryList";
import type { ClassSummary, Assignment, TradeNote } from "@/lib/classes";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";

export function LearningPage({ classes, user, staff, personal, teacher, assignments, notes }: { classes: ClassSummary[]; user: AppUser; staff: StaffUser | null; personal: boolean; teacher: boolean; assignments: Assignment[]; notes: TradeNote[] }) {
  const { t,language } = useLanguage();
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
    <AppHeader username={user.username} balance={user.balance} staff={staff} />
    <GettingStarted userId={user.id} />
    {teacher && <Link className="class-button mb-4 inline-block" href="/obuchenie/classes">{t("Учебный класс")}</Link>}
    <ClassSummaryList classes={classes} practice />
    {personal && <ClassAssignments initial={assignments} />}
    {notes.length > 0 && <section className="panel mb-5 rounded-lg p-5"><h2 className="text-lg">{t("Архив заметок к личным сделкам")}</h2>{notes.map((n,i)=><p key={i}>{new Date(n.trades.created_at).toLocaleString(language)} · {n.trades.side.toUpperCase()} {n.trades.asset_symbol} · {n.note}</p>)}</section>}
    <LessonList />
  </main>;
}
