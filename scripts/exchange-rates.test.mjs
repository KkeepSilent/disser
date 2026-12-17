import assert from "node:assert/strict";
import { loadTs } from "./learning-tools.mjs";
const { parseExchangeRates, rebaseExchangeRates, currencyInput } = loadTs("src/lib/exchange-rates.ts");
const source = { result: "success", base_code: "USD", time_last_update_unix: Math.floor(Date.now()/1000), rates: { USD: 1, EUR: 0.9, CNY: 7.2 } };
const usd = parseExchangeRates(source), eur = rebaseExchangeRates(usd, "EUR");
assert.equal(eur.rates.EUR, 1); assert.equal(eur.rates.CNY, 8); assert.equal(eur.rates.USD, 1 / 0.9);
for (const value of ["http://127.0.0.1", "usd", "__proto__", null]) assert.throws(() => currencyInput(value));
for (const value of [null, {}, { ...source, result: "error" }, { ...source, rates: { USD: 1, EUR: -1, CNY: 7 } }, { ...source, rates: { USD: 2, EUR: 1, CNY: 7 } }, { ...source, time_last_update_unix: Infinity }]) assert.throws(() => parseExchangeRates(value));
console.log("PASS: validated provider payloads, supported currencies, cross-rates and invalid input.");
