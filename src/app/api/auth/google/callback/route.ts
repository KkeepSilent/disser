import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { OAUTH_COOKIE, OAUTH_COOKIE_PATH, readCallback, validVerifier, type OAuthErrorCode } from "@/lib/oauth";
import { exchangeGoogleCode, googleAuthConfig, googleSession } from "@/lib/server/google-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { HttpError } from "@/lib/server/staff-auth";

// GET /api/auth/google/callback?code=... — Supabase Auth returns here after Google.
export async function GET(request: Request) {
  const store = await cookies();
  const verifier = store.get(OAUTH_COOKIE)?.value;
  // The verifier is single-use: remove it whatever the outcome.
  store.set(OAUTH_COOKIE, "", { httpOnly: true, sameSite: "lax", path: OAUTH_COOKIE_PATH, maxAge: 0 });
  const login = (error: OAuthErrorCode) => NextResponse.redirect(new URL(`/login?auth_error=${error}`, request.url), 303);
  const result = readCallback(new URL(request.url).searchParams);
  if ("error" in result) return login(result.error);
  if (!validVerifier(verifier)) return login("expired");
  try {
    await enforceRequestLimit(request, "google-callback", 10);
    const config = await googleAuthConfig();
    const user = await exchangeGoogleCode(config, result.code, verifier);
    await googleSession(user.id, request);
    return NextResponse.redirect(new URL("/", request.url), 303);
  } catch (error) {
    if (error instanceof HttpError) {
      const code: OAuthErrorCode = error.status === 429 ? "limit" : error.status === 503 ? "unavailable" : error.message === "expired" ? "expired" : "failed";
      return login(code);
    }
    console.error("Google sign-in failed", error);
    return login("failed");
  }
}
