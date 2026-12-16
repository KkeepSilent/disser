import "server-only";
import { cookies } from "next/headers";
import { hashSessionToken } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export const GOOGLE_SIGNUP_COOKIE = "trademind_google_signup";
export async function googleRegistrationToken() {
  const token = (await cookies()).get(GOOGLE_SIGNUP_COOKIE)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
export async function getGoogleRegistration(): Promise<{ email: string } | null> {
  const token = await googleRegistrationToken();
  if (!token) return null;
  const { data, error } = await getSupabaseAdmin().rpc("get_google_registration", { p_registration_hash: hashSessionToken(token) });
  if (error) throw error;
  return data;
}
export async function clearGoogleRegistration() {
  const token = await googleRegistrationToken();
  if (token) {
    const { error } = await getSupabaseAdmin().from("google_signup_requests").delete().eq("token_hash", hashSessionToken(token));
    if (error) throw error;
  }
  (await cookies()).set(GOOGLE_SIGNUP_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}
