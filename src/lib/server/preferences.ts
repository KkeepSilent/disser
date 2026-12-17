import "server-only";
import { getSessionToken, hashSessionToken } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError } from "@/lib/server/staff-auth";
import type { UserPreferences } from "@/lib/preferences";
export async function accountPreferences(values?: UserPreferences): Promise<UserPreferences> {
  const token = await getSessionToken();
  if (!token) throw new HttpError(401, "Требуется вход в систему.");
  const { data, error } = await getSupabaseAdmin().rpc("account_preferences", { p_token_hash: hashSessionToken(token), p_values: values ?? null });
  if (error?.code === "P0401") throw new HttpError(401, "Требуется вход в систему.");
  if (error) throw error;
  return data;
}
