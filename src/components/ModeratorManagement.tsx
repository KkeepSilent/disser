"use client";
import { useCallback, useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { staffRequest } from "@/lib/staff-request";
import { staffRoles, staffRoleLabels, type StaffRole } from "@/lib/staff-roles";
import type { StaffUser } from "@/lib/server/staff-auth";
type StaffAccount = StaffUser & { disabled: boolean };
export function ModeratorManagement({ currentId }: { currentId: string }) {
  const { t } = useLanguage();
  const [accounts, setAccounts] = useState<StaffAccount[]>([]), [username, setUsername] = useState(""), [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole | "teacher">("moderator"), [pending, setPending] = useState(false), [error, setError] = useState("");
  const refresh = useCallback(async () => { try { setAccounts((await staffRequest("/api/staff/accounts")).accounts); } catch { setError("Не удалось выполнить запрос."); } }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const [organizations, setOrganizations] = useState<{id:string;name:string}[]>([]);
  const [organization, setOrganization] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (role !== "teacher") return;
    let active = true;
    staffRequest("/api/staff/organizations").then(rows => {
      if (active) setOrganizations(rows);
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [role]);
  async function mutate(url: string, method: string, body?: unknown) {
    if (pending) return; setPending(true); setError(""); setNotice("");
    try { await staffRequest(url, method, body); await refresh(); if (method === "POST") { if (role === "teacher") setNotice(t("Преподаватель создан") + " · " + username); setUsername(""); setPassword(""); } }
    catch (error) { setError(error instanceof Error ? error.message : "Не удалось выполнить запрос."); }
    finally { setPending(false); }
  }
  return <section className="panel rounded-lg p-5"><h2 className="text-xl">{t("Создание пользователей")}</h2><form onSubmit={event => { event.preventDefault(); void mutate("/api/staff/accounts", "POST", { username, password, role, ...(role === "teacher" ? { organization } : {}) }); }} className="mt-4 flex flex-wrap items-end gap-3"><label className="text-sm">{t("Логин")}<input required autoComplete="off" pattern={role === "teacher" ? "[A-Za-z0-9_\\-]{6,32}" : "[a-z0-9_\\-]{3,32}"} value={username} disabled={pending} onChange={event => setUsername(event.target.value)} className="mt-1 block min-h-11 rounded-md border border-ink/20 px-3" /></label><label className="text-sm">{t("Пароль")}<input required type="password" autoComplete="new-password" minLength={14} maxLength={role === "teacher" ? 72 : 128} value={password} disabled={pending} onChange={event => setPassword(event.target.value)} className="mt-1 block min-h-11 rounded-md border border-ink/20 px-3" /></label><label className="text-sm">{t("Роль")}<select value={role} disabled={pending} onChange={event => setRole(event.target.value as StaffRole | "teacher")} className="mt-1 block min-h-11 rounded-md border border-ink/20 bg-white px-3">{staffRoles.map(value => <option key={value} value={value}>{t(staffRoleLabels[value])}</option>)}<option value="teacher">{t("Преподаватель")}</option></select></label>{role === "teacher" && <label className="text-sm">{t("Организация")}<select className="class-input" required value={organization} disabled={pending} onChange={event => setOrganization(event.target.value)}><option value="">{t("Выберите организацию")}</option>{organizations.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}<button disabled={pending || (role === "teacher" && !organization)} className="min-h-11 rounded-md bg-accent px-4 text-white disabled:opacity-50">{t(role === "teacher" ? "Создать преподавателя" : "Создать сотрудника")}</button></form><p className="mt-2 text-xs text-muted">{t(role === "teacher" ? "Пароль: 14–72 символа ASCII без пробелов, минимум 6 разных." : "Пароль: 14–128 символов, минимум 6 разных.")}</p>{notice && <p role="status">{notice}</p>}{error && <p role="alert" className="mt-3 text-sm text-coral-deep">{t(error)}</p>}<ul className="mt-5 space-y-3">{accounts.map(account => <li key={account.id} className="rounded-md bg-paper p-3"><div className="flex flex-wrap items-center justify-between gap-3"><span className="break-all font-semibold">{account.username} · {t(account.disabled ? "Отключён" : "Активен")}</span>{account.id === currentId ? <span className="text-xs text-muted">{t("Текущий аккаунт")}</span> : <div className="flex flex-wrap gap-2"><label className="sr-only" htmlFor={`role-${account.id}`}>{t("Роль")} {account.username}</label><select id={`role-${account.id}`} value={account.role} disabled={pending} onChange={event => void mutate(`/api/staff/accounts/${account.id}`, "PATCH", { role: event.target.value })} className="min-h-11 rounded border border-ink/20 bg-white px-2">{staffRoles.map(value => <option key={value} value={value}>{t(staffRoleLabels[value])}</option>)}</select><button disabled={pending} className="min-h-11 rounded border border-ink/20 px-3" onClick={() => void mutate(`/api/staff/accounts/${account.id}`, "PATCH", { disabled: !account.disabled })}>{t(account.disabled ? "Включить" : "Отключить")}</button><button disabled={pending} className="min-h-11 rounded border border-ink/20 px-3 text-coral-deep" onClick={() => { if (window.confirm(t("Удалить сотрудника?"))) void mutate(`/api/staff/accounts/${account.id}`, "DELETE"); }}>{t("Удалить")}</button></div>}</div></li>)}</ul></section>;
}
