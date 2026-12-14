"use client";
import { AppHeader } from "@/components/AppHeader";
import { GettingStarted } from "@/components/GettingStarted";
import { LessonList } from "@/components/LessonList";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";

export function LearningPage({ user, staff }: { user: AppUser; staff: StaffUser | null }) {
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
    <AppHeader username={user.username} balance={user.balance} staff={staff} />
    <GettingStarted userId={user.id} />
    <LessonList />
  </main>;
}
