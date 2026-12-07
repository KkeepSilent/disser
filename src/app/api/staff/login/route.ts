import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { createStaffSession, digestToken, HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { verifyStaffPassword } from "@/lib/server/staff-password";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const body = await request.json();
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9_-]{3,32}$/.test(username) || typeof body?.password !== "string" || body.password.length > 128) throw new HttpError(400, "Проверьте логин и пароль.");
    const db = getSupabaseAdmin();
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
    for (const key of [`user:${username}`, `ip:${ip}`]) {
      const { data: allowed, error } = await db.rpc("staff_login_guard", { p_key_hash: digestToken(key) });
      if (error) throw error;
      if (!allowed) throw new HttpError(429, "Слишком много попыток. Повторите через 15 минут.");
    }
    const { data, error } = await db.from("staff_accounts").select("id,username,role,password_hash,disabled").eq("username", username).maybeSingle();
    if (error) throw error;
    const valid = await verifyStaffPassword(body.password, data?.password_hash);
    if (!valid || !data || data.disabled) throw new HttpError(401, "Неверный логин или пароль.");
    await createStaffSession(data.id, data.password_hash, request);
    return json({ staff: { id: data.id, username: data.username, role: data.role } });
  } catch (error) { return staffError(error); }
}
