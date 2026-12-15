import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createPkcePair, googleAuthorizeUrl, OAUTH_CALLBACK_PATH, OAUTH_COOKIE, OAUTH_COOKIE_PATH, OAUTH_COOKIE_SECONDS } from "@/lib/oauth";
import { requireUser } from "@/lib/server/auth";
import { googleAuthConfig } from "@/lib/server/google-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { HttpError, isLocalRequest } from "@/lib/server/staff-auth";

// GET /api/auth/google — start "Sign in with Google". The first sign-in creates the account automatically.
export async function GET(request: Request) {
  const login = (error: string) => NextResponse.redirect(new URL(`/login?auth_error=${error}`, request.url), 303);
  try {
    if (await requireUser()) return NextResponse.redirect(new URL("/", request.url), 303);
    await enforceRequestLimit(request, "google", 10);
    const config = await googleAuthConfig();
    const { verifier, challenge } = createPkcePair();
    // The verifier binds the callback to this browser: a code from someone else's sign-in cannot be used here.
    (await cookies()).set(OAUTH_COOKIE, verifier, { httpOnly: true, secure: !isLocalRequest(request), sameSite: "lax", path: OAUTH_COOKIE_PATH, maxAge: OAUTH_COOKIE_SECONDS });
    const callback = new URL(OAUTH_CALLBACK_PATH, request.url).href;
    return NextResponse.redirect(googleAuthorizeUrl(config.url, callback, challenge), 303);
  } catch (error) {
    if (error instanceof HttpError) return login(error.status === 429 ? "limit" : "unavailable");
    console.error("Google sign-in could not start", error);
    return login("failed");
  }
}
