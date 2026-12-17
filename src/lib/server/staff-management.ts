import "server-only";
import { cookies } from "next/headers";
import { staffRoles } from "@/lib/staff-roles";
import { digestToken, HttpError, STAFF_COOKIE } from "@/lib/server/staff-auth";
import { strongPassword, hashStaffPassword } from "@/lib/server/staff-password";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
export async function staffValues(body: unknown, create = false) {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !["username", "password", "role", "disabled"].includes(key))) throw new HttpError(400, "Проверьте данные сотрудника.");
  const value = body as Record<string, unknown>, result: Record<string, string | boolean> = {};
  if (create || value.username !== undefined) {
    const name = typeof value.username === "string" ? value.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9_-]{3,32}$/.test(name)) throw new HttpError(400, "Логин: 3–32 латинских символа.");
    result.username = name;
  }
  if (create || value.role !== undefined) {
    if (!staffRoles.includes(value.role as typeof staffRoles[number])) throw new HttpError(400, "Укажите допустимую роль сотрудника.");
    result.role = value.role as string;
  }
  if (create || value.password !== undefined) {
    if (!strongPassword(value.password)) throw new HttpError(400, "Пароль: 14–128 символов, минимум 6 разных.");
    result.password_hash = await hashStaffPassword(value.password);
  }
  if (value.disabled !== undefined) {
    if (typeof value.disabled !== "boolean") throw new HttpError(400, "Проверьте данные сотрудника.");
    result.disabled = value.disabled;
  }
  return result;
}
export async function manageStaff(target: string | null, values: Record<string, string | boolean> = {}, remove = false) {
  if (target !== null && !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(target)) throw new HttpError(400, "Сотрудник не найден.");
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  const { data, error } = await getSupabaseAdmin().rpc("manage_staff_account", { p_token_hash: digestToken(token ?? ""), p_target: target, p_values: values, p_delete: remove });
  if (error) {
    const status = error.code === "23505" || error.code === "P0409" ? 409 : error.code === "P0002" ? 404 : error.code === "P0403" ? 403 : 500;
    throw new HttpError(status, error.code === "23505" ? "Этот логин уже занят." : status < 500 ? error.message : "Не удалось выполнить запрос.");
  }
  return data;
}
