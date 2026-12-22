import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { getSessionToken, hashSessionToken, requireUser } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { tournamentRpc } from "@/lib/server/tournaments";
async function notifications(read = false) {
  const token = await getSessionToken(); if (!token) throw new HttpError(401, "Требуется вход в систему.");
  return json(await tournamentRpc("account_notifications", { p_token_hash: hashSessionToken(token), p_read: read }));
}
export async function GET() { try { return await notifications(); } catch (error) { return staffError(error); } }
export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const id = new URL(request.url).searchParams.get("id");
    if (id === null) return await notifications(true);
    if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
      throw new HttpError(400, "Некорректный идентификатор.");
    }
    const user = await requireUser();
    if (!user) throw new HttpError(401, "Требуется вход в систему.");
    const { error } = await getSupabaseAdmin().from("user_notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", user.id).eq("id", id).is("read_at", null);
    if (error) throw error;
    return await notifications();
  } catch (error) { return staffError(error); }
}
