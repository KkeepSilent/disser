import "server-only";
import { unstable_cache } from "next/cache";
import { currencyInput, parseExchangeRates, rebaseExchangeRates } from "@/lib/exchange-rates";

const cachedUsdRates = unstable_cache(async () => {
  const response = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store", signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error("Курсы временно недоступны.");
  return parseExchangeRates(await response.json());
}, ["trademind-exchange-rates-v1"], { revalidate: 60 });
let pending: ReturnType<typeof cachedUsdRates> | null = null;
let snapshot: { data: Awaited<ReturnType<typeof cachedUsdRates>>; until: number } | null = null;
export async function fetchExchangeRates(base: string) {
  const currency = currencyInput(base);
  if (snapshot && Date.now() < snapshot.until) return rebaseExchangeRates(snapshot.data, currency);
  // Next's cache revalidates in the background. Pin one public USD snapshot for
  // a minute so simultaneous USD/EUR/CNY requests cannot mix cache generations.
  pending ??= cachedUsdRates().then(data => {
    snapshot = { data, until: Date.now() + 60000 };
    return data;
  }).finally(() => { pending = null; });
  return rebaseExchangeRates(await pending, currency);
}
