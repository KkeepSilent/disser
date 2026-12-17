import { cookies } from "next/headers";
import { digestToken, HttpError, json, requireStaffRoles, sameOrigin, STAFF_COOKIE, staffError } from "@/lib/server/staff-auth";
import { tournamentInput } from "@/lib/tournaments";
import { tournamentId, tournamentRpc } from "@/lib/server/tournaments";
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request); await requireStaffRoles(["admin", "organizer"]);
    let value; try { value = tournamentInput(await request.json()); } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Проверьте данные турнира."); }
    return json(await tournamentRpc("manage_tournament", { p_token_hash: digestToken((await cookies()).get(STAFF_COOKIE)?.value ?? ""), p_target: tournamentId((await context.params).id), p_title: value.title, p_event_date: value.event_date }));
  } catch (error) { return staffError(error); }
}
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request); await requireStaffRoles(["admin", "organizer"]);
    return json(await tournamentRpc("manage_tournament", { p_token_hash: digestToken((await cookies()).get(STAFF_COOKIE)?.value ?? ""), p_target: tournamentId((await context.params).id), p_delete: true }));
  } catch (error) { return staffError(error); }
}
