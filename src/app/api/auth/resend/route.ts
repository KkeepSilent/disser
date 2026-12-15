import { emailInput } from "@/lib/registration";
import { emailAuthClient, emailAuthError, emailOperationLimit } from "@/lib/server/email-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "signup", 5);
    const body = await request.json();
    let email;
    try { email = emailInput(body?.email); } catch { throw new HttpError(400, "Введите корректный email латиницей."); }
    await emailOperationLimit(email, "email-send", 1, 60);
    await enforceRequestLimit(request, "signup-created-hour", 3, 3600, "Лимит регистрации: не больше 3 аккаунтов в час с одного IP.");
    await enforceRequestLimit(request, "signup-created-day", 10, 86400, "Лимит регистрации: не больше 10 аккаунтов за 24 часа с одного IP.");
    const auth = await emailAuthClient();
    const { error } = await auth.auth.resend({ type: "signup", email, options: { emailRedirectTo: new URL("/auth/confirmed", request.url).href } });
    emailAuthError(error);
    return json({ ok: true }, 202);
  } catch (error) {
    const response = staffError(error);
    if (response.status === 429) response.headers.set("Retry-After", "3600");
    return response;
  }
}
