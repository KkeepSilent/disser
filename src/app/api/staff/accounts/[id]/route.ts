import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request);
    await requireStaff(true);
    const { id } = await context.params;
    const body = await request.json();
    if (typeof body?.disabled !== "boolean" || Object.keys(body).some(key => key !== "disabled")) throw new HttpError(400, "Разрешено только включение и отключение модератора.");
    const { data, error } = await getSupabaseAdmin().from("staff_accounts").update({ disabled: body.disabled }).eq("id", id).eq("role", "moderator").select("id,username,role,disabled").maybeSingle();
    if (error) throw error;
    if (!data) throw new HttpError(404, "Модератор не найден.");
    if (body.disabled) {
      const { error: sessionError } = await getSupabaseAdmin().from("staff_sessions").delete().eq("staff_id", id);
      if (sessionError) throw sessionError;
    }
    return json({ account: data });
  } catch (error) { return staffError(error); }
}
