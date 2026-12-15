// Pure helpers for "Sign in with Google" through Supabase Auth (OAuth 2.0 + PKCE).
// No Next.js or "@/..." imports so scripts/google-auth.test.mjs can load this file directly.
import { createHash, randomBytes } from "node:crypto";

export const OAUTH_COOKIE = "trademind_oauth";
export const OAUTH_COOKIE_PATH = "/api/auth/google";
export const OAUTH_COOKIE_SECONDS = 600;
export const OAUTH_CALLBACK_PATH = "/api/auth/google/callback";

import type { OAuthErrorCode } from "./oauth-errors";
export type { OAuthErrorCode };

export function base64Url(buffer: Buffer) {
  return buffer.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** RFC 7636: a 43-character verifier and its S256 challenge. */
export function createPkcePair() {
  const verifier = base64Url(randomBytes(32));
  return { verifier, challenge: pkceChallenge(verifier) };
}

export function pkceChallenge(verifier: string) {
  return base64Url(createHash("sha256").update(verifier).digest());
}

export function validVerifier(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43,128}$/.test(value);
}

/** Supabase Auth authorize URL; Supabase redirects back to redirectTo with ?code=... */
export function googleAuthorizeUrl(supabaseUrl: string, redirectTo: string, challenge: string) {
  const url = new URL("/auth/v1/authorize", supabaseUrl);
  url.searchParams.set("provider", "google");
  url.searchParams.set("redirect_to", redirectTo);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "s256");
  return url.href;
}

/** Maps the callback query to a short error code, or returns the authorization code. */
export function readCallback(params: URLSearchParams): { code: string } | { error: OAuthErrorCode } {
  const error = params.get("error");
  if (error) return { error: error === "access_denied" ? "cancelled" : "failed" };
  const code = params.get("code");
  if (!code || code.length > 512 || !/^[A-Za-z0-9._~-]+$/.test(code)) return { error: "failed" };
  return { code };
}
