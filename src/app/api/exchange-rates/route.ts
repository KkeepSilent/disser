import { requireUser, unauthorized } from "@/lib/server/auth";
import { currencyInput } from "@/lib/exchange-rates";
import { fetchExchangeRates } from "@/lib/server/exchange-rates";
import { json, staffError } from "@/lib/server/staff-auth";
export async function GET(request: Request) {
  try {
    if (!await requireUser()) return unauthorized();
    let base;
    try { base = currencyInput(new URL(request.url).searchParams.get("base") ?? "USD"); } catch { return json({ error: "Выберите валюту: USD, EUR или CNY." }, 400); }
    try { return json(await fetchExchangeRates(base)); } catch { return json({ error: "Курсы временно недоступны." }, 503); }
  } catch (error) { return staffError(error); }
}
