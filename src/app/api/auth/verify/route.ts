import { emailInput } from "@/lib/registration";
import { emailAuthClient, emailAuthError, emailOperationLimit, verifiedEmailSession } from "@/lib/server/email-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "email-verify", 5);
    const body = await request.json();
    let email;
    try { email = emailInput(body?.email); } catch { throw new HttpError(400, "Введите корректный email латиницей."); }
    if (typeof body?.code !== "string" || !/^[0-9]{6,8}$/.test(body.code)) throw new HttpError(400, "Введите код из письма.");
    await emailOperationLimit(email, "email-verify", 5, 600);
    const auth = await emailAuthClient();
    const { data, error } = await auth.auth.verifyOtp({ email, token: body.code, type: "signup" });
    emailAuthError(error);
    if (!data.user?.email_confirmed_at) throw new HttpError(403, "Подтвердите email перед входом.");
    try { return json(await verifiedEmailSession(data.user.id, request)); }
    finally { await auth.auth.signOut({ scope: "local" }); }
  } catch (error) {
    const response = staffError(error);
    if (response.status === 429) response.headers.set("Retry-After", "600");
    return response;
  }
}
