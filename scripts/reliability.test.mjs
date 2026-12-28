import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./learning-tools.mjs";
import vm from "node:vm";
import fs from "node:fs";
import ts from "typescript";
const { validStorageQuotes } = loadTs("src/lib/server/storage-quotes.ts");
const siteExports = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/lib/server/telegram-site.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: siteExports, URL });
const { telegramSettingsUrl } = siteExports;
const now = 1798398000000;
const quot = (usd, offset = 0) => ({ usd, last_updated_at: (now + offset) / 1000 });

test("valid assets survive partial, missing, stale or malformed provider response", () => {
  const values = validStorageQuotes({
    bitcoin: quot(51000), ethereum: quot(3100), solana: quot(100, -360000),
    monero: quot(-1), ripple: { usd: 1, last_updated_at: "1798398000" },
    litecoin: quot(100, 31000), trx: quot(10), // unregistered provider ID ignored
  }, now);
  assert.equal(values.length, 2);
  assert.equal(values[0].symbol, "BTC");
  assert.equal(values[1].symbol, "ETH");
  assert.equal(values[0].quoted_at, new Date(now).toISOString());
  for (const payload of [null, {}, 3, [], { bitcoin: null }, { bitcoin: quot(Infinity) }]) assert.equal(validStorageQuotes(payload, now).length, 0);
});

test("telegram linking uses only explicitly configured HTTPS origin", () => {
  assert.equal(telegramSettingsUrl("https://staging.example.test/"), "https://staging.example.test/account/settings");
  for (const value of [undefined, "", "http://example.test", "https://example.test/course", "https://user:pass@example.test", "https://example.test/?q=1", "https://example.test/#x", "javascript:alert(1)"]) {
    assert.throws(() => telegramSettingsUrl(value));
  }
});

test("refresh persists only valid rows and tolerates a partially unavailable feed", async () => {
  const calls = [];
  const db = { from(table) {
    assert.equal(table, "asset_quotes");
    return { select: async () => ({ data: [], error: null }), upsert: async quotes => { calls.push(...quotes); return { error: null }; } };
  }};
  const exports = {};
  const code = fs.readFileSync("src/lib/server/storage.ts", "utf8").replace('import "server-only";', "");
  const require = specifier => {
    if (specifier === "@/lib/storage") return loadTs("src/lib/storage.ts");
    if (specifier === "@/lib/server/storage-quotes") return { validStorageQuotes };
    if (specifier === "@/lib/server/supabase-admin") return { getSupabaseAdmin: () => db };
    throw new Error("Unexpected import");
  };
  vm.runInNewContext(ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, require, URLSearchParams, AbortSignal,
    fetch: async () => ({ ok: true, json: async () => ({ bitcoin: { usd: 51000, last_updated_at: Date.now() / 1000 }, ethereum: null }) })
  });
  assert.equal(await exports.refreshStorageQuotes(), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].symbol, "BTC");
  assert.equal(await exports.refreshStorageQuotes(), false); // partial response starts backoff
  assert.equal(calls.length, 1);
});
