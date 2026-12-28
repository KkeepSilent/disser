import { getSessionToken, hashSessionToken, unauthorized } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { json, staffError } from "@/lib/server/staff-auth";
export async function GET(request: Request) {
  try {
    const token = await getSessionToken(); if (!token) return unauthorized();
    const params = new URL(request.url).searchParams;
    if (params.get("valuation") !== "equity") return json({ error: "Обновите страницу для нового рейтинга." }, 409);
    const page = Number(params.get("page") ?? 1);
    if (!Number.isInteger(page) || page < 1 || page > 10000) return json({ error: "Проверьте параметры списка." }, 400);
    const { data, error } = await getSupabaseAdmin().rpc("get_equity_leaderboard", { p_token_hash: hashSessionToken(token), p_page: page });
    if (error?.code === "P0401") return unauthorized();
    if (error) throw error;
    return json(data);
  } catch (error) { return staffError(error); }
}
