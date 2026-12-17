import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import type { StaffRole } from "@/lib/staff-roles";

export type StaffUser = { id: string; username: string; role: StaffRole };
export const STAFF_COOKIE = "trademind_staff";
export const SESSION_SECONDS = 8 * 60 * 60;
export const digestToken = (token: string) => createHash("sha256").update(token).digest("hex");
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function isLocalRequest(request: Request) {
  try { return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(`http://${request.headers.get("host")}`).hostname); } catch { return false; }
}
export function isSameOrigin(request: Request) {
  try {
    const origin = new URL(request.headers.get("origin") ?? "");
    return origin.host === request.headers.get("host") && (origin.protocol === "https:" || (origin.protocol === "http:" && isLocalRequest(request)));
  } catch { return false; }
}
export function sameOrigin(request: Request) {
  if (!isSameOrigin(request)) throw new HttpError(403, "Запрос с другого сайта запрещён.");
}
export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
export function staffError(error: unknown) {
  if (error instanceof HttpError) return json({ error: error.message }, error.status);
  if (error instanceof SyntaxError) return json({ error: "Некорректный JSON." }, 400);
  return json({ error: "Не удалось выполнить запрос. Повторите позже." }, 500);
}
export async function getStaff(): Promise<StaffUser | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { data, error } = await getSupabaseAdmin().from("staff_sessions")
    .select("staff_accounts!inner(id,username,role,disabled)").eq("token_hash", digestToken(token))
    .gt("expires_at", new Date().toISOString()).maybeSingle();
  if (error) throw error;
  const account = data?.staff_accounts as unknown as (StaffUser & { disabled: boolean }) | undefined;
  return account && !account.disabled ? { id: account.id, username: account.username, role: account.role } : null;
}
export async function requireStaff(adminOnly = false) {
  const staff = await getStaff();
  if (!staff) throw new HttpError(401, "Войдите в кабинет управления.");
  if (adminOnly && staff.role !== "admin") throw new HttpError(403, "Доступно только администратору.");
  return staff;
}
export async function requireStaffRoles(roles: readonly StaffRole[]) {
  const staff = await requireStaff();
  if (!roles.includes(staff.role)) throw new HttpError(403, "Недостаточно прав для этого действия.");
  return staff;
}
export async function createStaffSession(staffId: string, passwordHash: string, request: Request) {
  const token = randomBytes(32).toString("hex");
  const { data: created, error } = await getSupabaseAdmin().rpc("create_staff_session", { p_staff_id: staffId, p_password_hash: passwordHash, p_token_hash: digestToken(token) });
  if (error) throw error;
  if (!created) throw new HttpError(401, "Неверный логин или пароль.");
  const local = isLocalRequest(request);
  (await cookies()).set(STAFF_COOKIE, token, { httpOnly: true, secure: !local, sameSite: "strict", path: "/", maxAge: SESSION_SECONDS });
}
