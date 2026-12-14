import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { SUPPORT_EMAIL } from "@/lib/public-contact";
import { HttpError, json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";

export function POST() {
  return json({ error: `Форма обратной связи удалена. Напишите на ${SUPPORT_EMAIL}.`, email: SUPPORT_EMAIL }, 410);
}
export async function GET() {
  try {
    await requireStaff(true);
    const { data, error } = await getSupabaseAdmin().from("contact_messages").select("id,name,email,message,processed,created_at").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(50);
    if (error) throw error;
    return json({ messages: data });
  } catch (error) { return staffError(error); }
}
export async function PATCH(request: Request) {
  try {
    sameOrigin(request); await requireStaff(true);
    const body = await request.json();
    if (typeof body?.id !== "string" || !/^[a-f0-9-]{36}$/i.test(body.id)) throw new HttpError(400, "Сообщение не найдено.");
    const { error } = await getSupabaseAdmin().from("contact_messages").update({ processed: true }).eq("id", body.id);
    if (error) throw error;
    return json({ ok: true });
  } catch (error) { return staffError(error); }
}
