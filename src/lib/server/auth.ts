import "server-only";
import { pageBootstrap } from "@/lib/server/bootstrap";
import type { AccountDashboard } from "@/lib/account";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { digestToken, getStaff, isLocalRequest, isSameOrigin, STAFF_COOKIE } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export type AppUser = {
  id: string;
  username: string;
  role: "admin" | "user";
  balance: number;
  rewards?: AccountDashboard["daily_rewards"];
};

type DemoUser = AppUser & { demo_reset_at: string | null };

export function getDemoBalance() {
  const configured = Math.round(Number(process.env.DEMO_BALANCE?.trim() || "25000") * 100) / 100;
  if (!Number.isFinite(configured) || configured <= 0 || configured > 1_000_000_000_000) {
    throw new Error("DEMO_BALANCE должен быть положительным числом до 1 000 000 000 000.");
  }
  return configured;
}

export async function getDemoUser(): Promise<DemoUser> {
  const username = (process.env.DEMO_USERNAME?.trim() || "edu").toLowerCase();
  if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(username)) {
    throw new Error("DEMO_USERNAME должен содержать от 2 до 32 букв, цифр, дефисов или подчёркиваний.");
  }
  const supabase = getSupabaseAdmin();
  async function findUser() {
    const { data, error } = await supabase.from("app_users")
      .select("id, username, role, balance, demo_reset_at")
      .eq("username", username)
      .maybeSingle<DemoUser>();
    if (error) throw error;
    return data ? { ...data, balance: Number(data.balance) } : null;
  }

  const existing = await findUser();
  if (existing) return existing;

  // The existing RPC hashes a random password to satisfy the legacy NOT NULL column.
  const { data, error } = await supabase.rpc("create_app_user", {
    p_username: username, p_password: randomBytes(32).toString("base64url"),
    p_balance: getDemoBalance(), p_role: "user"
  });
  if (error?.code === "23505") {
    const concurrent = await findUser();
    if (concurrent) return concurrent;
  }
  if (error) throw error;
  const created = Array.isArray(data) ? data[0] : data;
  if (!created) throw new Error("Не удалось создать демо-счёт.");
  return { ...created, balance: Number(created.balance), demo_reset_at: null };
}

export const SESSION_COOKIE = "trademind_user";
export const SESSION_TTL_SECONDS = 7 * 86400;
export const hashSessionToken = digestToken;

export async function getSessionToken() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export async function setSessionCookie(token: string, request: Request) {
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure: !isLocalRequest(request), sameSite: "lax", path: "/", maxAge: SESSION_TTL_SECONDS });
}

export async function clearSessionCookie() {
  (await cookies()).set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

export async function createUserSession(username: string, password: string, request: Request) {
  const token = randomBytes(32).toString("hex");
  const source = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const { data, error } = await getSupabaseAdmin().rpc("login_app_session", { p_username: username, p_password: password, p_token_hash: hashSessionToken(token), p_source_hash: digestToken(source) });
  if (error) throw error;
  if (data.user) await setSessionCookie(token, request);
  return data as { user?: AppUser; error?: string; status?: number };
}

export async function deleteUserSession() {
  const token = await getSessionToken();
  const staffToken = (await cookies()).get(STAFF_COOKIE)?.value;
  if (token || staffToken) {
    const { error } = await getSupabaseAdmin().rpc("logout_app_sessions", { p_app_token_hash: token ? hashSessionToken(token) : null, p_staff_token_hash: staffToken ? digestToken(staffToken) : null });
    if (error) throw error;
  }
  await clearSessionCookie();
  (await cookies()).set(STAFF_COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
}

export async function requireUser(request?: Request): Promise<AppUser | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const { data, error } = await getSupabaseAdmin().rpc("get_app_session", { p_token_hash: hashSessionToken(token), p_renew: Boolean(request) });
  if (error) throw error;
  if (request && data?.session_renewed) await setSessionCookie(token, request);
  return data?.user ? { ...data.user, balance: Number(data.user.balance) } : null;
}

export async function getPageUser() {
  const { user } = await pageBootstrap();
  if (!user) redirect("/login");
  return user;
}

export async function accountAdminGuard(request: Request) {
  const staff = await getStaff();
  if (!staff) return await requireUser() ? forbidden() : unauthorized();
  if (request.method === "GET" && staff.role === "moderator") return null;
  return staff.role === "admin" && matchesSecret(request.headers.get("x-admin-key"), process.env.ADMIN_API_KEY)
    && (request.method === "GET" || isSameOrigin(request)) ? null : forbidden();
}

export function matchesSecret(actual: string | null, expected: string | undefined) {
  if (!actual || !expected) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(actual), digest(expected));
}

export function unauthorized() {
  return NextResponse.json({ error: "Требуется вход в систему." }, { status: 401 });
}

export function forbidden() {
  return NextResponse.json({ error: "Недостаточно прав для этого действия." }, { status: 403 });
}

export function errorResponse(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
      ? error.message
      : "Не удалось выполнить запрос к базе данных.";
  if (/fetch failed|abort|timeout/i.test(message)) return NextResponse.json({ error: "Соединение с сервером временно недоступно." }, { status: 503 });
  const status = message.includes("SUPABASE_URL") || message.includes("SUPABASE_SERVICE_ROLE_KEY") || message.includes("SUPABASE_SECRET_KEY") ? 503 : 500;
  return NextResponse.json({ error: message }, { status });
}

