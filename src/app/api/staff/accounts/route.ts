import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { usernameInput } from "@/lib/registration";
import { personalAccount, uuid } from "@/lib/server/classes";
import { strongPassword } from "@/lib/server/staff-password";
import { manageStaff, staffValues } from "@/lib/server/staff-management";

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
    if (body?.role === "teacher") {
      let username: string;
      try { username = usernameInput(body.username); } catch (e) { throw new HttpError(400, (e as Error).message); }
      if (!personalAccount(username)) throw new HttpError(409, "Этот логин уже занят.");
      if (!strongPassword(body.password) || !/^[!-~]{14,72}$/.test(body.password)) throw new HttpError(400, "Пароль: 14–72 символа ASCII без пробелов, минимум 6 разных.");
      const { error } = await getSupabaseAdmin().rpc("create_organization_teacher", { p_org: uuid(body.organization), p_username: username, p_password: body.password });
      if (error?.code === "23505") throw new HttpError(409, "Этот логин уже занят.");
      if (error?.code === "P0002") throw new HttpError(404, "Организация не найдена.");
      if (error) throw error;
      return json({ ok: true }, 201);
    }
    return json(await manageStaff(null, await staffValues(body, true)), 201);
  } catch (error) { return staffError(error); }
}
