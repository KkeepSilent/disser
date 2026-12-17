import { getSessionToken, hashSessionToken, unauthorized } from "@/lib/server/auth";
import { json, staffError } from "@/lib/server/staff-auth";
import { tournamentRpc } from "@/lib/server/tournaments";
export async function GET(request: Request) {
  try {
    const token = await getSessionToken(); if (!token) return unauthorized();
    const params = new URL(request.url).searchParams;
    const page = Number(params.get("page") ?? 1);
    if (!Number.isInteger(page) || page < 1 || page > 10000) return json({ error: "Проверьте параметры списка." }, 400);
    return json(await tournamentRpc("list_tournaments", { p_token_hash: hashSessionToken(token), p_status: params.get("status") ?? "active", p_query: params.get("q") ?? "", p_page: page }));
  } catch (error) { return staffError(error); }
}
