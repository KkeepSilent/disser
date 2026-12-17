import { getSessionToken, hashSessionToken } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { tournamentRpc } from "@/lib/server/tournaments";
async function notifications(read = false) {
  const token = await getSessionToken(); if (!token) throw new HttpError(401, "Требуется вход в систему.");
  return json(await tournamentRpc("account_notifications", { p_token_hash: hashSessionToken(token), p_read: read }));
}
export async function GET() { try { return await notifications(); } catch (error) { return staffError(error); } }
export async function PATCH(request: Request) { try { sameOrigin(request); return await notifications(true); } catch (error) { return staffError(error); } }
