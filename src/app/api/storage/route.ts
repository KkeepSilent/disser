import { getSessionToken, hashSessionToken } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { tournamentRpc } from "@/lib/server/tournaments";
import { refreshStorageQuotes } from "@/lib/server/storage";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { settlementUsd, storageOrder } from "@/lib/storage";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
async function tokenHash() {
  const token = await getSessionToken(); if (!token) throw new HttpError(401, "Требуется вход в систему."); return hashSessionToken(token);
}
export async function GET() {
  try {
    const hash = await tokenHash();
    // Validate the session before accessing an external price source.
    await tournamentRpc("get_app_session", { p_token_hash: hash, p_renew: false }).then(identity => { if (!identity?.user) throw new HttpError(401, "Требуется вход в систему."); });
    await refreshStorageQuotes();
    return json(await tournamentRpc("storage_state", { p_token_hash: hash }));
  } catch (error) { return staffError(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request); const hash = await tokenHash(); await enforceRequestLimit(request, "storage-order", 60);
    let order; try { order = storageOrder(await request.json()); } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Проверьте монету и количество."); }
    if (order.action === "buy") {
      const session = await tournamentRpc("get_app_session", { p_token_hash: hash, p_renew: false });
      if (!session?.user?.id) throw new HttpError(401, "Требуется вход в систему.");
      const db = getSupabaseAdmin();
      const quote = await db.from("asset_quotes").select("price_usd").eq("symbol", order.symbol).maybeSingle();
      if (quote.error) throw quote.error;
      if (quote.data && settlementUsd(order.quantity, Number(quote.data.price_usd), true) === 0) {
        // A retry of an already settled order must still reach the idempotent RPC.
        const previous = await db.from("storage_transactions").select("request_id")
          .eq("user_id", session.user.id).eq("request_id", order.request_id).maybeSingle();
        if (previous.error) throw previous.error;
        if (!previous.data) throw new HttpError(400, "Минимальная сумма — $0.01.");
      }
    }
    // Quotes are refreshed by GET. Orders always use the trusted DB snapshot, never a client price.
    return json(await tournamentRpc("storage_order", { p_token_hash: hash, p_symbol: order.symbol, p_action: order.action, p_quantity: order.quantity, p_request_id: order.request_id }));
  } catch (error) { return staffError(error); }
}
