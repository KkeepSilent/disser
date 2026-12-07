import { cookies } from "next/headers";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { digestToken, HttpError, json, requireStaff, sameOrigin, STAFF_COOKIE, staffError } from "@/lib/server/staff-auth";
import { hashStaffPassword, strongPassword, verifyStaffPassword } from "@/lib/server/staff-password";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const staff = await requireStaff();
    const body = await request.json();
    if (typeof body?.currentPassword !== "string" || !body.currentPassword || body.currentPassword.length > 128)
      throw new HttpError(400, "Введите текущий пароль.");
    if (!strongPassword(body?.newPassword)) throw new HttpError(400, "Пароль: 14–128 символов, минимум 6 разных.");
    if (body.newPassword !== body.confirmPassword) throw new HttpError(400, "Пароли не совпадают.");
    if (body.currentPassword === body.newPassword) throw new HttpError(400, "Новый пароль должен отличаться от текущего.");
    const db = getSupabaseAdmin();
    const { data: allowed, error: guardError } = await db.rpc("staff_login_guard", { p_key_hash: digestToken(`password:${staff.id}`) });
    if (guardError) throw guardError;
    if (!allowed) throw new HttpError(429, "Слишком много попыток. Повторите через 15 минут.");
    const { data: account, error } = await db.from("staff_accounts").select("password_hash").eq("id", staff.id).eq("disabled", false).maybeSingle();
    if (error) throw error;
    const valid = await verifyStaffPassword(body.currentPassword, account?.password_hash);
    if (!valid || !account) throw new HttpError(401, "Неверный текущий пароль.");
    const cookieStore = await cookies();
    const token = cookieStore.get(STAFF_COOKIE)?.value;
    if (!token) throw new HttpError(401, "Войдите в кабинет управления.");
    const { data: changed, error: changeError } = await db.rpc("change_staff_password", {
      p_token_hash: digestToken(token), p_expected_hash: account.password_hash,
      p_new_hash: await hashStaffPassword(body.newPassword)
    });
    if (changeError) throw changeError;
    if (!changed) throw new HttpError(409, "Сессия или пароль изменились. Войдите заново.");
    cookieStore.set(STAFF_COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
    return json({ ok: true });
  } catch (error) { return staffError(error); }
}
