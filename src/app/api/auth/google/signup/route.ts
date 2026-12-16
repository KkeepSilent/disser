import { randomBytes } from "node:crypto";
import { usernameInput } from "@/lib/registration";
import { hashSessionToken, requireUser, setSessionCookie } from "@/lib/server/auth";
import { clearGoogleRegistration, googleRegistrationToken } from "@/lib/server/google-registration";
import { enforceRequestLimit, requestAddressHash } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "google-signup", 5);
    if (await requireUser()) throw new HttpError(409, "Сначала выйдите из текущего аккаунта.");
    const registration = await googleRegistrationToken();
    if (!registration) throw new HttpError(401, "Срок завершения регистрации истёк. Войдите через Google ещё раз.");
    const body = await request.json();
    let username;
    try { username = usernameInput(body?.username); } catch { throw new HttpError(400, "Логин: 6–32 символа — латинские буквы, цифры, дефис или подчёркивание."); }
    const token = randomBytes(32).toString("hex");
    const { data, error } = await getSupabaseAdmin().rpc("finish_google_registration", {
      p_registration_hash: hashSessionToken(registration), p_username: username,
      p_token_hash: hashSessionToken(token), p_source_hash: requestAddressHash(request)
    });
    if (error?.code === "23505") throw new HttpError(409, "Этот логин уже занят.");
    if (error?.code === "P0401") { await clearGoogleRegistration(); throw new HttpError(401, "Срок завершения регистрации истёк. Войдите через Google ещё раз."); }
    if (error) throw error;
    if (data?.status === 429) {
      const response = json({ error: "Слишком много регистраций с одного IP. Попробуйте позже." }, 429);
      response.headers.set("Retry-After", String(data.retry_after)); return response;
    }
    await setSessionCookie(token, request);
    await clearGoogleRegistration();
    return json({ user: data.user }, 201);
  } catch (error) { return staffError(error); }
}
