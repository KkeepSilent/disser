export const storageAssets = [
  { symbol: "BTC", name: "Bitcoin", id: "bitcoin", apr: 0.1 },
  { symbol: "ETH", name: "Ethereum", id: "ethereum", apr: 1.5 },
  { symbol: "SOL", name: "Solana", id: "solana", apr: 2 },
  { symbol: "XMR", name: "Monero", id: "monero", apr: 0.2 },
  { symbol: "XRP", name: "XRP", id: "ripple", apr: 0.5 },
  { symbol: "LTC", name: "Litecoin", id: "litecoin", apr: 0.3 },
  { symbol: "TON", name: "Toncoin", id: "the-open-network", apr: 1.8 },
  { symbol: "POL", name: "Polygon", id: "polygon-ecosystem-token", apr: 2 },
  { symbol: "BNB", name: "BNB", id: "binancecoin", apr: 1 },
  { symbol: "TRX", name: "TRON", id: "tron", apr: 1.2 }
] as const;
export type StorageSymbol = typeof storageAssets[number]["symbol"];
export type StorageAsset = { symbol: StorageSymbol; price_usd: number | null; quoted_at: string | null; apr: number; available: number; staked: number };
export type StorageState = { balance: number; short_reserve: number; assets: StorageAsset[]; quotes_available: boolean };
export function freshQuote(asset: StorageAsset, now = Date.now()) {
  const age = asset.quoted_at ? now - Date.parse(asset.quoted_at) : Infinity;
  return Number(asset.price_usd) > 0 && age >= -30000 && age < 360000;
}
export function storageOrder(input: unknown) {
  const body = input as Record<string, unknown> | null;
  const symbol = body?.symbol, action = body?.action, quantity = body?.quantity, key = body?.request_id;
  if (!storageAssets.some(asset => asset.symbol === symbol) || !["buy", "sell", "stake", "unstake"].includes(String(action)) || typeof quantity !== "string" || !/^\d{1,12}(\.\d{1,12})?$/.test(quantity) || Number(quantity) <= 0 || !Number.isFinite(Number(quantity)) || typeof key !== "string" || !/^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key)) throw new Error("Проверьте монету и количество.");
  return { symbol: symbol as StorageSymbol, action: action as string, quantity, request_id: key };
}
