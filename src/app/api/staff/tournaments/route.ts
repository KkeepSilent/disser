import { cookies } from "next/headers";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { digestToken, HttpError, json, requireStaffRoles, sameOrigin, STAFF_COOKIE, staffError } from "@/lib/server/staff-auth";
import { tournamentInput } from "@/lib/tournaments";
import { tournamentRpc } from "@/lib/server/tournaments";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
export async function GET() {
  try {
    const staff = await requireStaffRoles(["admin", "organizer"]);
    let query = getSupabaseAdmin().from("tournaments").select("id,title,event_date,created_by,description,participant_limit,prize_type,prize_pool,prizes,settled_at").order("event_date", { ascending: false }).limit(200);
    if (staff.role === "organizer") query = query.eq("created_by", staff.id);
    const { data, error } = await query; if (error) throw error; return json({ tournaments: data });
  } catch (error) { return staffError(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request); await requireStaffRoles(["admin", "organizer"]); await enforceRequestLimit(request, "tournaments-manage", 20);
    let value; try { value = tournamentInput(await request.json()); } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Проверьте данные турнира."); }
    const token = (await cookies()).get(STAFF_COOKIE)?.value;
    return json(await tournamentRpc("save_tournament", { p_token_hash: digestToken(token ?? ""), p_target: null, p_values: value }), 201);
  } catch (error) { return staffError(error); }
}
