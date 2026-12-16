import "server-only";
import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { hashSessionToken, setSessionCookie } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export async function supabaseAuthConfiguration() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new HttpError(503, "Вход по email пока не настроен.");
  // Fail closed if email confirmation was disabled in the Supabase dashboard.
  let response: Response;
  try { response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(10000) }); }
  catch { throw new HttpError(503, "Сервис входа временно недоступен. Повторите позже."); }
  const settings = await response.json();
  if (!response.ok) throw new HttpError(503, "Сервис входа временно недоступен. Повторите позже.");
  return { url, key, settings };
}

export async function emailAuthClient(): Promise<SupabaseClient> {
  const { url, key, settings } = await supabaseAuthConfiguration();
  if (settings.mailer_autoconfirm !== false || settings.external?.email !== true) throw new HttpError(503, "Вход по email пока не настроен.");
  // A fresh instance prevents one user's Auth tokens from affecting another request.
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

export function emailAuthError(error: { code?: string; status?: number } | null) {
  if (!error) return;
  if (error.status === 429) throw new HttpError(429, "Слишком много запросов. Повторите позже.");
  if (error.code === "email_not_confirmed") throw new HttpError(403, "Подтвердите email перед входом.");
  if (["email_address_not_authorized", "email_provider_disabled"].includes(error.code ?? "")) throw new HttpError(503, "Отправка писем пока не настроена. Обратитесь к автору сайта.");
  if ((error.status ?? 0) >= 500) throw new HttpError(503, "Сервис входа временно недоступен. Повторите позже.");
  throw new HttpError(400, "Не удалось подтвердить email. Проверьте код или запросите новый.");
}

export async function emailOperationLimit(email: string, scope: string, limit: number, seconds: number) {
  const { data, error } = await getSupabaseAdmin().rpc("take_request_slot", { p_key: `${scope}:${hashSessionToken(email)}`, p_limit: limit, p_seconds: seconds });
  if (error) throw error;
  if (!data) throw new HttpError(429, "Слишком много запросов. Повторите позже.");
}

export async function verifiedEmailSession(authId: string, request: Request) {
  const token = randomBytes(32).toString("hex");
  const { data, error } = await getSupabaseAdmin().rpc("create_verified_email_session", { p_auth_user_id: authId, p_token_hash: hashSessionToken(token) });
  if (error?.code === "P0401") throw new HttpError(403, "Подтвердите email перед входом.");
  if (error) throw error;
  await setSessionCookie(token, request);
  return data;
}
