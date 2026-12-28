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
export type StorageState = { balance: number; short_reserve: number; equity?: number | null; assets: StorageAsset[]; quotes_available: boolean };
export function freshQuote(asset: Pick<StorageAsset, "price_usd" | "quoted_at">, now = Date.now()) {
  const age = asset.quoted_at ? now - Date.parse(asset.quoted_at) : Infinity;
  return Number(asset.price_usd) > 0 && age >= -30000 && age < 360000;
}
export function storageOrder(input: unknown) {
  const body = input as Record<string, unknown> | null;
  const symbol = body?.symbol, action = body?.action, quantity = body?.quantity, key = body?.request_id;
  if (!storageAssets.some(asset => asset.symbol === symbol) || !["buy", "sell", "stake", "unstake"].includes(String(action)) || typeof quantity !== "string" || !validStorageQuantity(quantity) || typeof key !== "string" || !/^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key)) throw new Error("Проверьте монету и количество.");
  return { symbol: symbol as StorageSymbol, action: action as string, quantity, request_id: key };
}

export function validStorageQuantity(quantity: string) {
  return /^\d{1,12}(\.\d{1,12})?$/.test(quantity) && Number(quantity) > 0;
}

export function spendableBalance(state: Pick<StorageState, "balance" | "short_reserve">) {
  return Math.max(0, Math.round(state.balance * 100) - Math.round(state.short_reserve * 100)) / 100;
}

// Match storage_order's decimal ceil (buy) and floor (sell) without floating-point cent drift.
export function settlementUsd(quantity: string, price: number, buy: boolean) {
  const [mantissa, exponent = "0"] = String(price).split("e");
  const decimals = (value: string) => value.split(".")[1]?.length ?? 0;
  const scale = decimals(quantity) + decimals(mantissa) - Number(exponent);
  const divisor = BigInt("1" + "0".repeat(scale));
  const cents = BigInt(quantity.replace(".", "")) * BigInt(mantissa.replace(".", "")) * BigInt(100);
  if (cents < divisor) return 0;
  return Number((buy ? cents + divisor - BigInt(1) : cents) / divisor) / 100;
}

export function storagePreview(asset: StorageAsset, action: string, quantity: string, cash: number) {
  if (!quantity) return { error: "", total: null };
  if (!validStorageQuantity(quantity)) return { error: "Введите количество больше нуля. До 12 цифр до и после запятой.", total: null };
  const qty = Number(quantity);
  if (action === "stake" || action === "unstake") {
    const error = action === "stake" ? (qty > asset.available ? "Недостаточно монет для Earn." : "")
      : (qty > asset.staked ? "Недостаточно монет в Earn." : "");
    return { error, total: null };
  }
  if (!freshQuote(asset)) return { error: "Обновите цены перед сделкой.", total: null };
  const total = settlementUsd(quantity, Number(asset.price_usd), action === "buy");
  if (total < 0.01) return { error: "Минимальная сумма — $0.01.", total: null };
  if (action === "sell" && qty > asset.available) return { error: "Недостаточно монет для продажи.", total };
  if (action === "buy" && total > cash) return { error: "Недостаточно средств для покупки.", total };
  return { error: "", total };
}
