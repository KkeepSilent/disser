import { createUserSession, errorResponse } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { emailInput } from "@/lib/registration";
import { emailAuthClient, emailOperationLimit, verifiedEmailSession } from "@/lib/server/email-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "login", 5);
    const body = await request.json();
    const username = typeof (body?.email ?? body?.username) === "string" ? (body.email ?? body.username).trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (username.includes("@")) {
      let email;
      try { email = emailInput(username); } catch { throw new HttpError(400, "Введите корректный email латиницей."); }
      if (!password || password.length > 72) throw new HttpError(400, "Введите email и пароль.");
      await emailOperationLimit(email, "email-login", 10, 600);
      const auth = await emailAuthClient();
      const { data, error } = await auth.auth.signInWithPassword({ email, password });
      if (error?.code === "email_not_confirmed") throw new HttpError(403, "Подтвердите email перед входом.");
      if (error?.status === 429) throw new HttpError(429, "Слишком много запросов. Повторите позже.");
      if (error || !data.user?.email_confirmed_at) throw new HttpError(401, "Неверный email или пароль.");
      try { return json(await verifiedEmailSession(data.user.id, request)); }
      finally { await auth.auth.signOut({ scope: "local" }); }
    }
    // Existing username-only accounts remain usable; new ones have random legacy passwords.
    if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(username) || Buffer.byteLength(password) < 1 || Buffer.byteLength(password) > 72) throw new HttpError(400, "Введите логин и пароль длиной до 72 байт.");
    const result = await createUserSession(username, password, request);
    return result.user ? json({ user: result.user }) : json({ error: result.error }, result.status ?? 401);
  } catch (error) {
    return error instanceof HttpError || error instanceof SyntaxError ? staffError(error) : errorResponse(error);
  }
}
