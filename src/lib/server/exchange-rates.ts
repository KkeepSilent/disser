import "server-only";
import { unstable_cache } from "next/cache";
import { currencyInput, parseExchangeRates, rebaseExchangeRates } from "@/lib/exchange-rates";

const cachedUsdRates = unstable_cache(async () => {
  const response = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error("Курсы временно недоступны.");
  return parseExchangeRates(await response.json());
}, ["trademind-exchange-rates-v1"], { revalidate: 60 });
let pending: ReturnType<typeof cachedUsdRates> | null = null;
export async function fetchExchangeRates(base: string) {
  const currency = currencyInput(base);
  pending ??= cachedUsdRates().finally(() => { pending = null; });
  return rebaseExchangeRates(await pending, currency);
}
