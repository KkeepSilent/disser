import "server-only";
import { storageAssets } from "@/lib/storage";
import { validStorageQuotes } from "@/lib/server/storage-quotes";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

let updating: Promise<boolean> | null = null;
let retryAfter = 0;
export async function refreshStorageQuotes(): Promise<boolean> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.from("asset_quotes").select("symbol,quoted_at");
  if (error) throw error;
  if (data?.length === storageAssets.length && data.every(q => Date.now() - Date.parse(q.quoted_at) < 300000 && Date.parse(q.quoted_at) <= Date.now() + 30000)) return true;
  if (updating) return updating;
  if (Date.now() < retryAfter) return false;
  updating = (async () => {
    try {
      const params = new URLSearchParams({ ids: storageAssets.map(a => a.id).join(","), vs_currencies: "usd", include_last_updated_at: "true" });
      const response = await fetch(`https://api.coingecko.com/api/v3/simple/price?${params}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("Quotes unavailable");
      const quotes = validStorageQuotes(await response.json());
      if (!quotes.length) throw new Error("Quotes unavailable");
      // Persist every valid symbol, retaining the last known quote for missing/stale symbols.
      // The monotonic update trigger also protects against concurrent refreshes on other instances.
      const saved = await db.from("asset_quotes").upsert(quotes); if (saved.error) throw saved.error;
      if (quotes.length < storageAssets.length) retryAfter = Date.now() + 30000;
      return true;
    } catch { retryAfter = Date.now() + 30000; return false; }
    finally { updating = null; }
  })();
  return updating;
}
