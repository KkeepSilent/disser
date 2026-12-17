import { getSessionToken, hashSessionToken, unauthorized } from "@/lib/server/auth";
import { json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { tournamentId, tournamentRpc } from "@/lib/server/tournaments";
async function register(request: Request, context: { params: Promise<{ id: string }> }, join: boolean) {
  try {
    sameOrigin(request); const token = await getSessionToken(); if (!token) return unauthorized();
    await enforceRequestLimit(request, "tournament-registration", 30);
    return json(await tournamentRpc("register_for_tournament", { p_token_hash: hashSessionToken(token), p_tournament_id: tournamentId((await context.params).id), p_register: join }));
  } catch (error) { return staffError(error); }
}
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) { return register(request, context, true); }
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) { return register(request, context, false); }
