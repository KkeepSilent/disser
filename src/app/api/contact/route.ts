import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { HttpError, json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request); await enforceRequestLimit(request, "contact", 5);
    const body = await request.json();
    if (body?.website) return json({ ok: true }, 202);
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const message = typeof body?.message === "string" ? body.message.trim() : "";
    if (name.length < 2 || name.length > 80 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 20 || message.length > 5000) throw new HttpError(400, "Укажите имя, корректный email и сообщение от 20 до 5000 символов.");
    const db = getSupabaseAdmin();
    const cleanup = await db.from("contact_messages").delete().lt("expires_at", new Date().toISOString());
    if (cleanup.error) throw cleanup.error;
    const { error } = await db.from("contact_messages").insert({ name, email, message });
    if (error) throw error;
    return json({ ok: true }, 201);
  } catch (error) { return staffError(error); }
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
