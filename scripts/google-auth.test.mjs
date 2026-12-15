import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { loadTs } from "./learning-tools.mjs";

const oauth = loadTs("src/lib/oauth.ts");
const { oauthErrorMessage, OAUTH_ERRORS } = loadTs("src/lib/oauth-errors.ts");

test("PKCE pair follows RFC 7636 (S256)", () => {
  const { verifier, challenge } = oauth.createPkcePair();
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(challenge, createHash("sha256").update(verifier).digest("base64url"));
  assert.notEqual(oauth.createPkcePair().verifier, verifier);
  // RFC 7636 appendix B example.
  assert.equal(oauth.pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  assert.ok(oauth.validVerifier(verifier));
  for (const bad of [undefined, "", "short", "a".repeat(129), "has space ".repeat(5)]) assert.equal(oauth.validVerifier(bad), false);
});

test("authorize URL asks Supabase for Google with PKCE and our callback", () => {
  const url = new URL(oauth.googleAuthorizeUrl("https://ref.supabase.co", "https://site.example/api/auth/google/callback", "challenge"));
  assert.equal(url.origin + url.pathname, "https://ref.supabase.co/auth/v1/authorize");
  assert.equal(url.searchParams.get("provider"), "google");
  assert.equal(url.searchParams.get("redirect_to"), "https://site.example/api/auth/google/callback");
  assert.equal(url.searchParams.get("code_challenge"), "challenge");
  assert.equal(url.searchParams.get("code_challenge_method"), "s256");
});

test("callback query is read strictly", () => {
  const read = query => oauth.readCallback(new URLSearchParams(query));
  assert.deepEqual({ ...read("code=abc-123.X_~") }, { code: "abc-123.X_~" });
  assert.deepEqual({ ...read("error=access_denied&error_description=x") }, { error: "cancelled" });
  assert.deepEqual({ ...read("error=server_error") }, { error: "failed" });
  assert.deepEqual({ ...read("") }, { error: "failed" });
  assert.deepEqual({ ...read("code=" + encodeURIComponent("<script>")) }, { error: "failed" });
  assert.deepEqual({ ...read("code=" + "a".repeat(513)) }, { error: "failed" });
});

test("only known error codes produce a message", () => {
  for (const code of Object.keys(OAUTH_ERRORS)) assert.equal(oauthErrorMessage(code), OAUTH_ERRORS[code]);
  for (const code of [null, "", "toString", "__proto__", "<b>"]) assert.equal(oauthErrorMessage(code), null);
});
