import { createUserSession, errorResponse } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { emailInput } from "@/lib/registration";
import { emailAuthClient, emailOperationLimit, verifiedEmailSession } from "@/lib/server/email-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "login", 5);
    const body = await request.json();
    const username = typeof (body?.email ?? body?.username) === "string" ? (body.email ?? body.username).trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!password || Buffer.byteLength(password) > 72) throw new HttpError(400, "Введите логин или email и пароль сайта.");
    let email: string | null = null;
    if (username.includes("@")) {
      try { email = emailInput(username); } catch { throw new HttpError(400, "Введите корректный email латиницей."); }
    } else {
      if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(username)) throw new HttpError(400, "Введите логин или email и пароль сайта.");
      // Resolve the email on the server only; never expose it in the login response.
      const admin = getSupabaseAdmin();
      const { data: account, error: accountError } = await admin.from("app_users").select("auth_user_id").eq("username", username).maybeSingle();
      if (accountError) throw accountError;
      if (account?.auth_user_id) {
        const { data, error } = await admin.auth.admin.getUserById(account.auth_user_id);
        if (error || !data.user?.email) throw new HttpError(503, "Сервис входа временно недоступен. Повторите позже.");
        email = data.user.email;
      }
    }
    if (email) {
      await emailOperationLimit(email, "email-login", 10, 600);
      const auth = await emailAuthClient();
      const { data, error } = await auth.auth.signInWithPassword({ email, password });
      if (error?.code === "email_not_confirmed") throw new HttpError(403, "Подтвердите email перед входом.");
      if (error?.status === 429) throw new HttpError(429, "Слишком много запросов. Повторите позже.");
      if (error || !data.user?.email_confirmed_at) throw new HttpError(401, "Неверный логин, email или пароль сайта.");
      try { return json(await verifiedEmailSession(data.user.id, request)); }
      finally { await auth.auth.signOut({ scope: "local" }); }
    }
    // Accounts created before email registration keep their existing local password.
    const result = await createUserSession(username, password, request);
    return result.user ? json({ user: result.user }) : json({ error: result.error }, result.status ?? 401);
  } catch (error) {
    return error instanceof HttpError || error instanceof SyntaxError ? staffError(error) : errorResponse(error);
  }
}
