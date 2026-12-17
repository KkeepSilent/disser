import type { ExchangeRates } from "@/lib/exchange-rates";
let cached: { data: ExchangeRates; until: number } | null = null;
let pending: Promise<ExchangeRates> | null = null;
// Only public exchange rates are shared; no profile/session data is retained here.
export function clientExchangeRates(): Promise<ExchangeRates> {
  if (cached && Date.now() < cached.until) return Promise.resolve(cached.data);
  if (pending) return pending;
  pending = fetch("/api/exchange-rates?base=USD", { signal: AbortSignal.timeout(10000) }).then(async r => {
    if (!r.ok) throw new Error("Exchange rates unavailable");
    const data: ExchangeRates = await r.json(); cached = { data, until: Date.now() + 55000 }; return data;
  }).finally(() => { pending = null; });
  return pending;
}
