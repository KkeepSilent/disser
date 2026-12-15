import { randomBytes } from "node:crypto";
import { registrationInput } from "@/lib/registration";
import { hashSessionToken, requireUser } from "@/lib/server/auth";
import { emailAuthClient, emailAuthError, emailOperationLimit } from "@/lib/server/email-auth";
import { enforceRequestLimit, requestAddressHash } from "@/lib/server/rate-limit";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export async function POST(request: Request) {
  let retryAfter = 60;
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "signup", 5);
    retryAfter = 3600;
    await enforceRequestLimit(request, "signup-hour", 20, 3600, "Слишком много попыток регистрации. Повторите через час.");
    if (await requireUser()) throw new HttpError(409, "Сначала выйдите из текущего аккаунта.");
    const body = await request.json();
    if (typeof body?.website === "string" && body.website.trim()) throw new HttpError(400, "Не удалось создать аккаунт.");
    let input;
    try { input = registrationInput(body); } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Проверьте данные регистрации."); }
    const auth = await emailAuthClient();
    retryAfter = 60;
    await emailOperationLimit(input.email, "email-send", 1, 60);
    const ticket = randomBytes(32).toString("hex"), ticketHash = hashSessionToken(ticket);
    const { data, error } = await getSupabaseAdmin().rpc("reserve_email_signup", { p_username: input.username, p_email: input.email, p_ticket_hash: ticketHash, p_source_hash: requestAddressHash(request) });
    if (error?.code === "23505") throw new HttpError(409, "Этот логин уже занят.");
    if (error?.code === "22023") throw new HttpError(400, "Проверьте данные регистрации.");
    if (error) throw error;
    if (data?.status === 429) {
      retryAfter = data.retry_after;
      throw new HttpError(429, data.error);
    }
    try {
      const { error: signupError } = await auth.auth.signUp({ email: input.email, password: input.password, options: { data: { signup_ticket: ticket }, emailRedirectTo: new URL("/auth/confirmed", request.url).href } });
      emailAuthError(signupError);
      // No app session until the user actually confirms ownership of the email.
      return json({ requires_confirmation: true }, 202);
    } finally {
      const { error: cleanupError } = await getSupabaseAdmin().from("email_signup_tickets").delete().eq("token_hash", ticketHash);
      if (cleanupError) console.error("Could not remove expired signup ticket", { code: cleanupError.code });
    }
  } catch (error) {
    const response = staffError(error);
    if (response.status === 429) response.headers.set("Retry-After", String(retryAfter));
    return response;
  }
}
