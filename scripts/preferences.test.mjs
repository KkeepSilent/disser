import assert from "node:assert/strict";
import { loadTs } from "./learning-tools.mjs";
const { defaultPreferences, preferencesInput, historyDays, refreshMilliseconds } = loadTs("src/lib/preferences.ts");
assert.equal(preferencesInput(defaultPreferences).currency,"USD");
for (const value of [null, [], {}, { ...defaultPreferences,user_id:"forged" }, { ...defaultPreferences,currency:"BTC" }, { ...defaultPreferences,theme:null }, { ...defaultPreferences,date_range:"all" }, { ...defaultPreferences,refresh_interval:"0s" }]) assert.throws(() => preferencesInput(value));
assert.equal(historyDays("1D"),1); assert.equal(historyDays("7D"),7); assert.equal(historyDays("30D"),30); assert.equal(historyDays("1M",new Date("2026-02-16T00:00:00Z")),16);
assert.equal(refreshMilliseconds("1s"),1000); assert.equal(refreshMilliseconds("5s"),5000); assert.equal(refreshMilliseconds("15s"),15000);
console.log("PASS: strict preferences, calendar-month statistics and screen refresh intervals.");
