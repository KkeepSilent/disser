import { createUserSession, errorResponse } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await enforceRequestLimit(request, "login", 5);
    const body = await request.json();
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!/^[\p{L}\p{N}_-]{2,32}$/u.test(username) || Buffer.byteLength(password) < 1 || Buffer.byteLength(password) > 72) throw new HttpError(400, "Введите логин и пароль длиной до 72 байт.");
    const result = await createUserSession(username, password, request);
    return result.user ? json({ user: result.user }) : json({ error: result.error }, result.status ?? 401);
  } catch (error) {
    return error instanceof HttpError || error instanceof SyntaxError ? staffError(error) : errorResponse(error);
  }
}
