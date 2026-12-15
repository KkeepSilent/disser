import "server-only";
import { randomBytes } from "node:crypto";
import { hashSessionToken, setSessionCookie } from "@/lib/server/auth";
import { HttpError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requestAddressHash } from "@/lib/server/rate-limit";

type AuthConfig = { url: string; key: string };

function headers(key: string, token = key) {
  return { apikey: key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

/** Supabase URL and publishable key, only if the Google provider is enabled in Supabase Auth. */
export async function googleAuthConfig(): Promise<AuthConfig> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new HttpError(503, "unavailable");
  let response: Response;
  try {
    response = await fetch(`${url}/auth/v1/settings`, { headers: headers(key), cache: "no-store", signal: AbortSignal.timeout(10000) });
  } catch { throw new HttpError(503, "unavailable"); }
  const settings = await response.json().catch(() => null);
  if (!response.ok || settings?.external?.google !== true) throw new HttpError(503, "unavailable");
  return { url, key };
}

type GoogleUser = { id: string; email?: string; email_confirmed_at?: string | null; app_metadata?: { providers?: string[] } };

/** Exchanges the one-time code for a Supabase user, then revokes that Supabase session:
 *  the application keeps only its own httpOnly session cookie. */
export async function exchangeGoogleCode({ url, key }: AuthConfig, code: string, verifier: string): Promise<GoogleUser> {
  const response = await fetch(`${url}/auth/v1/token?grant_type=pkce`, {
    method: "POST", headers: headers(key), cache: "no-store", signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ auth_code: code, code_verifier: verifier })
  });
  const data = await response.json().catch(() => null);
  if (response.status === 429) throw new HttpError(429, "limit");
  if (!response.ok || !data?.user?.id) throw new HttpError(400, "expired");
  if (typeof data.access_token === "string") {
    await fetch(`${url}/auth/v1/logout?scope=local`, { method: "POST", headers: headers(key, data.access_token), cache: "no-store", signal: AbortSignal.timeout(10000) }).catch(() => undefined);
  }
  const user = data.user as GoogleUser;
  if (!user.email_confirmed_at || !user.app_metadata?.providers?.includes("google")) throw new HttpError(403, "failed");
  return user;
}

/** Creates (on first sign-in) or finds the learning account and opens an app session. */
export async function googleSession(authUserId: string, request: Request) {
  const token = randomBytes(32).toString("hex");
  const { data, error } = await getSupabaseAdmin().rpc("create_oauth_session", {
    p_auth_user_id: authUserId, p_token_hash: hashSessionToken(token), p_source_hash: requestAddressHash(request)
  });
  if (error?.code === "P0429") throw new HttpError(429, "limit");
  if (error?.code === "P0401") throw new HttpError(403, "failed");
  if (error) throw error;
  await setSessionCookie(token, request);
  return data as { user: { id: string; username: string }; created: boolean };
}
