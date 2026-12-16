import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { GOOGLE_FLOW_COOKIE, readGoogleFlow } from "@/lib/google-oauth";
import { hashSessionToken, setSessionCookie } from "@/lib/server/auth";
import { googleAuthClient } from "@/lib/server/google-auth";
import { enforceRequestLimit, requestAddressHash } from "@/lib/server/rate-limit";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { clearGoogleRegistration, GOOGLE_SIGNUP_COOKIE } from "@/lib/server/google-registration";
import { isLocalRequest } from "@/lib/server/staff-auth";

function failed(request: Request, reason: string) {
  const url = new URL("/login", request.url);
  url.searchParams.set("auth_error", reason);
  return NextResponse.redirect(url, { status: 303, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

export async function GET(request: Request) {
  const url = new URL(request.url), store = await cookies();
  const flow = readGoogleFlow(store.get(GOOGLE_FLOW_COOKIE)?.value, url.searchParams.get("flow"));
  if (!flow) return failed(request, "google_state");
  store.set(GOOGLE_FLOW_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/api/auth/google", maxAge: 0 });
  if (url.searchParams.has("error")) return failed(request, "google_cancelled");
  const code = url.searchParams.get("code");
  if (!code || code.length > 2048) return failed(request, "google_state");
  try {
    await enforceRequestLimit(request, "google-callback", 10);
    const { client } = await googleAuthClient(flow.verifier);
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error || !data.user?.email_confirmed_at) return failed(request, "google_failed");
    try {
      const token = randomBytes(32).toString("hex");
      const result = await getSupabaseAdmin().rpc("complete_google_login", { p_auth_user_id: data.user.id, p_token_hash: hashSessionToken(token), p_source_hash: requestAddressHash(request) });
      if (result.error) return failed(request, "google_failed");
      if (result.data?.status === 429) return failed(request, "google_limit");
      await clearGoogleRegistration();
      if (result.data?.requires_registration) {
        const registrationToken = randomBytes(32).toString("hex");
        const pending = await getSupabaseAdmin().rpc("prepare_google_registration", { p_auth_user_id: data.user.id, p_registration_hash: hashSessionToken(registrationToken) });
        if (pending.error) return failed(request, "google_failed");
        store.set(GOOGLE_SIGNUP_COOKIE, registrationToken, { httpOnly: true, secure: !isLocalRequest(request), sameSite: "lax", path: "/", maxAge: 600 });
        return NextResponse.redirect(new URL("/auth/signup/google", request.url), { status: 303, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
      }
      await setSessionCookie(token, request);
      return NextResponse.redirect(new URL("/", request.url), { status: 303, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    } finally { await client.auth.signOut({ scope: "local" }); }
  } catch { return failed(request, "google_failed"); }
}
