import { storageAssets } from "@/lib/storage";

export function validStorageQuotes(payload: unknown, now = Date.now()) {
  const prices = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  return storageAssets.flatMap(asset => {
    const value = prices[asset.id];
    if (!value || typeof value !== "object") return [];
    const { usd: price, last_updated_at: seconds } = value as Record<string, unknown>;
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0 || price >= 1e9 ||
      typeof seconds !== "number" || !Number.isFinite(seconds)) return [];
    const timestamp = seconds * 1000;
    if (now - timestamp >= 360000 || timestamp > now + 30000) return [];
    return [{ symbol: asset.symbol, price_usd: price, quoted_at: new Date(timestamp).toISOString(), provider: "CoinGecko" }];
  });
}
