"use client";

import Link from "next/link";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import type { StaffUser } from "@/lib/server/staff-auth";

export function LogoutButton({ mode = "user" }: { mode?: "user" | "staff" }) {
  const { t } = useLanguage();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function logout() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(mode === "staff" ? "/api/staff/logout" : "/api/auth/logout", { method: "POST", signal: AbortSignal.timeout(10000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось выйти.");
      window.location.replace(mode === "staff" ? "/admin/login" : "/login");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Не удалось выйти.");
      setPending(false);
    }
  }

  return <div>
    <button type="button" disabled={pending} onClick={() => void logout()} className="inline-flex min-h-11 w-36 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md bg-white px-3 text-sm font-semibold text-steel shadow-sm hover:bg-paper disabled:opacity-50">
      <LogOut size={16} aria-hidden="true" />{t(pending ? "Выходим…" : "Выйти")}
    </button>
    {error && <p role="alert" className="mt-2 max-w-xs text-sm text-coral-deep">{t(error)}</p>}
  </div>;
}

export function StaffSessionControls({ staff }: { staff: StaffUser | null }) {
  const { t } = useLanguage();
  return <div className="flex flex-wrap items-center gap-3">
    {staff && <Link href="/admin" className="inline-flex min-h-11 w-44 items-center text-sm font-semibold text-steel underline underline-offset-2"><span className="truncate" title={`${staff.username} · ${t(staff.role === "admin" ? "Администратор" : "Модератор")}`}>{staff.username} · {t(staff.role === "admin" ? "Администратор" : "Модератор")}</span></Link>}
    <LogoutButton />
  </div>;
}
