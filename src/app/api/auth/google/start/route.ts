import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { encodeGoogleFlow, GOOGLE_FLOW_COOKIE, GOOGLE_FLOW_SECONDS, GOOGLE_VERIFIER_KEY } from "@/lib/google-oauth";
import { requireUser } from "@/lib/server/auth";
import { googleAuthClient } from "@/lib/server/google-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { HttpError, isLocalRequest, json, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "google-login", 5);
    if (await requireUser()) return json({ url: "/" });
    const { client, values } = await googleAuthClient();
    const state = randomBytes(32).toString("hex");
    const callback = new URL("/api/auth/google/callback", request.url);
    callback.searchParams.set("flow", state);
    const { data, error } = await client.auth.signInWithOAuth({ provider: "google", options: {
      redirectTo: callback.href, skipBrowserRedirect: true, scopes: "openid email profile", queryParams: { prompt: "select_account" }
    } });
    const verifier = values.get(GOOGLE_VERIFIER_KEY);
    if (error || !data.url || !verifier || new URL(data.url).searchParams.get("code_challenge_method") !== "s256") throw new HttpError(503, "Не удалось начать вход через Google. Повторите позже.");
    (await cookies()).set(GOOGLE_FLOW_COOKIE, encodeGoogleFlow({ state, verifier, issuedAt: Date.now() }), {
      httpOnly: true, secure: !isLocalRequest(request), sameSite: "lax", path: "/api/auth/google", maxAge: GOOGLE_FLOW_SECONDS
    });
    return json({ url: data.url });
  } catch (error) { return staffError(error); }
}
