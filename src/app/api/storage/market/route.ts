import { requireUser } from "@/lib/server/auth";
import { json, staffError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { storageAssets } from "@/lib/storage";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (!user) return json({ error: "Требуется вход в систему." }, 401);
    const params = new URL(request.url).searchParams;
    const symbol = params.get("symbol");
    const page = Number(params.get("page") ?? 1);
    if (!storageAssets.some(a => a.symbol === symbol) || !Number.isSafeInteger(page) || page < 1 || page > 1000000) {
      return json({ error: "Некорректный запрос." }, 400);
    }
    const db = getSupabaseAdmin();
    const [quotes, trades] = await Promise.all([
      db.from("spot_quote_history").select("quoted_at,price_usd").eq("symbol", symbol).order("quoted_at", { ascending: false }).limit(120),
      db.from("storage_transactions").select("id,symbol,action,price_usd,quantity,cash_delta,created_at", { count: "exact" })
        .eq("user_id", user.id).eq("symbol", symbol).in("action", ["buy", "sell"])
        .order("created_at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * 5, page * 5 - 1)
    ]);
    if (quotes.error || trades.error) throw quotes.error ?? trades.error;
    return json({ quotes: quotes.data.reverse(), trades: trades.data, count: trades.count });
  } catch (error) { return staffError(error); }
}
