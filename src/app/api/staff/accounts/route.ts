import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { hashStaffPassword, strongPassword } from "@/lib/server/staff-password";

export async function GET() {
  try {
    await requireStaff(true);
    const { data, error } = await getSupabaseAdmin().from("staff_accounts").select("id,username,role,disabled,created_at").order("created_at");
    if (error) throw error;
    return json({ accounts: data });
  } catch (error) { return staffError(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await requireStaff(true);
    const body = await request.json();
    const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
    if (!/^[a-z0-9_-]{3,32}$/.test(username) || !strongPassword(body?.password)) throw new HttpError(400, "Логин: 3–32 латинских символа. Пароль: 14–128 символов, минимум 6 разных.");
    if (body.role !== undefined && body.role !== "moderator") throw new HttpError(403, "Можно создавать только модераторов.");
    const { data, error } = await getSupabaseAdmin().from("staff_accounts").insert({ username, password_hash: await hashStaffPassword(body.password), role: "moderator" }).select("id,username,role,disabled").single();
    if (error?.code === "23505") throw new HttpError(409, "Этот логин уже занят.");
    if (error) throw error;
    return json({ account: data }, 201);
  } catch (error) { return staffError(error); }
}
