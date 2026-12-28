import assert from "node:assert/strict";
import { test } from "node:test";
import { loadTs } from "./learning-tools.mjs";
const { parsePendingScenarioOrder, isScenarioOrderReceipt, isDefinitiveScenarioOrderRejection, scenarioOrderStorageKey } = loadTs("src/lib/scenario-order.ts");
const order = {
  request_id: "00000000-0000-4000-8000-000000000001", scenario_id: "panic-selloff",
  session_id: "00000000-0000-4000-8000-000000000002", lesson_id: null, entry_reason: "",
  side: "buy", quantity: .01, stop_loss: 95, expected_price: 100
};

test("pending scenario order restores original ID, session and quote without recomputing from current market", () => {
  const serialized = JSON.stringify(order);
  assert.equal(JSON.stringify(parsePendingScenarioOrder(serialized)), serialized);
  assert.notEqual(scenarioOrderStorageKey("user1"), scenarioOrderStorageKey("user2"));
  assert.equal(parsePendingScenarioOrder("invalid"), null);
  assert.equal(parsePendingScenarioOrder(JSON.stringify({ ...order, request_id: "new" })), null);
});

test("an order receipt must match the pending request identity", () => {
  const receipt = { request_id: order.request_id, trade_id: order.session_id, replayed: true };
  assert.equal(isScenarioOrderReceipt(receipt, order.request_id), true);
  assert.equal(isScenarioOrderReceipt({ ...receipt, request_id: order.session_id }, order.request_id), false);
  assert.equal(isScenarioOrderReceipt({ trade_id: order.session_id }, order.request_id), false);
});

test("unconfirmed network failures or rate-limits do not discard idempotency key", () => {
  for (const status of [401, 429, 500, 503, 504]) assert.equal(isDefinitiveScenarioOrderRejection(status, { error: "test" }), false);
  for (const status of [400, 403, 409]) assert.equal(isDefinitiveScenarioOrderRejection(status, { error: "test" }), true);
  assert.equal(isDefinitiveScenarioOrderRejection(409, null), false);
});
