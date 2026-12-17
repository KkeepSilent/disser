import { getSessionToken, hashSessionToken, requireUser, clearSessionCookie } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { emailAuthClient } from "@/lib/server/email-auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { tournamentRpc } from "@/lib/server/tournaments";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await requireUser(), token = await getSessionToken();
    if (!user || !token) throw new HttpError(401, "Требуется вход в систему.");
    await enforceRequestLimit(request, "account-password", 5, 900);
    const db = getSupabaseAdmin();
    const slot = await db.rpc("take_request_slot", { p_key: `password-user:${user.id}`, p_limit: 5, p_seconds: 900 });
    if (slot.error) throw slot.error; if (!slot.data) throw new HttpError(429, "Слишком много попыток. Повторите через 15 минут.");
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body) || !["code", "change"].includes(body.action ?? "change") || !["password", "email"].includes(body.mode ?? "password")) throw new HttpError(400, "Проверьте данные.");
    const { data: account, error } = await db.from("app_users").select("auth_user_id").eq("id", user.id).single();
    if (error) throw error;
    if (body.action !== "code") {
      if (typeof body.newPassword !== "string" || body.newPassword.length < 8 || body.newPassword.length > 72 || /[^\x21-\x7E]/.test(body.newPassword)) throw new HttpError(400, "Пароль: 8–72 символа — латинские буквы, цифры и знаки, без пробелов.");
      if (body.newPassword !== body.confirmPassword) throw new HttpError(400, "Пароли не совпадают.");
      if (body.newPassword === body.currentPassword) throw new HttpError(400, "Новый пароль должен отличаться от текущего.");
    }
    if (!account.auth_user_id) {
      if (body.action === "code" || body.mode === "email") throw new HttpError(400, "К этому аккаунту не привязан email.");
      if (typeof body.currentPassword !== "string" || !body.currentPassword || body.currentPassword.length > 72) throw new HttpError(400, "Введите текущий пароль.");
      await tournamentRpc("change_legacy_password", { p_token_hash: hashSessionToken(token), p_current: body.currentPassword, p_new: body.newPassword });
    } else {
      const { data: native, error: nativeError } = await db.auth.admin.getUserById(account.auth_user_id);
      if (nativeError || !native.user.email || !native.user.email_confirmed_at) throw new HttpError(409, "Подтвердите email перед сменой пароля.");
      const client = await emailAuthClient();
      if (body.action === "code") {
        const { error } = await client.auth.signInWithOtp({ email: native.user.email, options: { shouldCreateUser: false } });
        if (error) throw new HttpError(error.status === 429 ? 429 : 503, "Не удалось отправить код. Повторите позже.");
        return json({ ok: true });
      }
      let accessToken: string;
      if (body.mode === "email") {
        if (typeof body.code !== "string" || !/^\d{6,10}$/.test(body.code)) throw new HttpError(400, "Введите код из письма.");
        const { data, error } = await client.auth.verifyOtp({ email: native.user.email, token: body.code, type: "email" });
        if (error || data.user?.id !== account.auth_user_id || !data.session) throw new HttpError(403, "Неверный или просроченный код.");
        accessToken = data.session.access_token;
      } else {
        if (typeof body.currentPassword !== "string" || !body.currentPassword || body.currentPassword.length > 72) throw new HttpError(400, "Введите текущий пароль.");
        const { data, error } = await client.auth.signInWithPassword({ email: native.user.email, password: body.currentPassword });
        if (error || data.user?.id !== account.auth_user_id || !data.session) throw new HttpError(403, "Неверный текущий пароль.");
        accessToken = data.session.access_token;
      }
      const changed = await client.auth.updateUser({ password: body.newPassword });
      if (changed.error) throw new HttpError(400, changed.error.code === "same_password" ? "Новый пароль должен отличаться от текущего." : "Не удалось сменить пароль. Запросите новый код из письма.");
      // Revoke both native Auth refresh sessions and all custom application sessions.
      const revoked = await db.auth.admin.signOut(accessToken, "global"); if (revoked.error) throw revoked.error;
      const removed = await db.from("app_sessions").delete().eq("user_id", user.id); if (removed.error) throw removed.error;
    }
    await clearSessionCookie();
    return json({ ok: true });
  } catch (error) { return staffError(error); }
}
