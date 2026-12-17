export const currencies = ["USD", "EUR", "CNY"] as const;
export type Currency = typeof currencies[number];
export type ExchangeRates = { base: Currency; rates: Record<Currency, number>; updated_at: string; fetched_at: string };
export function currencyInput(value: unknown): Currency {
  if (!currencies.includes(value as Currency)) throw new Error("Выберите валюту: USD, EUR или CNY.");
  return value as Currency;
}
export function parseExchangeRates(value: unknown): ExchangeRates {
  const data = value as { result?: string; base_code?: string; rates?: Record<string, unknown>; time_last_update_unix?: number } | null;
  if (!data || data.result !== "success" || data.base_code !== "USD" || !data.rates || !Number.isFinite(data.time_last_update_unix) || !data.time_last_update_unix || data.time_last_update_unix < 1 || data.time_last_update_unix * 1000 > Date.now() + 300000) throw new Error("Курсы временно недоступны.");
  const rates = {} as Record<Currency, number>;
  for (const currency of currencies) {
    const rate = data.rates[currency];
    if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0 || rate > 10000) throw new Error("Курсы временно недоступны.");
    rates[currency] = rate;
  }
  if (rates.USD !== 1) throw new Error("Курсы временно недоступны.");
  return { base: "USD", rates, updated_at: new Date(data.time_last_update_unix * 1000).toISOString(), fetched_at: new Date().toISOString() };
}
export function rebaseExchangeRates(data: ExchangeRates, base: Currency): ExchangeRates {
  return { ...data, base, rates: Object.fromEntries(currencies.map(currency => [currency, data.rates[currency] / data.rates[base]])) as Record<Currency, number> };
}
