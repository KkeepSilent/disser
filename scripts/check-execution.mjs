import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { database } from "./learning-tools.mjs";
const db = database(), base = "http://127.0.0.1:3000", username = `qa_cost_${randomBytes(5).toString("hex")}`, password = randomBytes(24).toString("base64url");
let userId, cookie = "";
async function call(path, body) {
  const response = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers: { Origin: base, "Content-Type": "application/json", Cookie: cookie, "x-forwarded-for": username }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const value of response.headers.getSetCookie()) if (value.startsWith("trademind_user=")) cookie = value.split(";")[0];
  return { status: response.status, data: await response.json() };
}
try {
  const created = await db.rpc("create_app_user", { p_username: username, p_password: password, p_balance: 25000, p_role: "user" });
  if (created.error) throw created.error;
  userId = created.data.id;
  assert.equal((await call("/api/auth/login", { username, password })).status, 200);
  let state = (await call("/api/market/live?scenario_id=uptrend-basics")).data;
  const common = { scenario_id: "uptrend-basics", session_id: state.session_id };
  state = (await call("/api/market/live", { ...common, action: "pause" })).data;
  let pnl = 0;
  for (const side of ["buy", "sell"]) {
    const opened = await call("/api/trades", { ...common, side, quantity: .01, expected_price: state.current_price, stop_loss: null });
    assert.equal(opened.status, 201, JSON.stringify(opened.data));
    const trade = opened.data.trade;
    assert.equal(trade.execution_model, "crypto-practice-v1");
    assert.ok(trade.fee_entry > 0);
    assert.ok(side === "buy" ? trade.entry_price > trade.quoted_entry_price : trade.entry_price < trade.quoted_entry_price);
    const closed = await call(`/api/trades/${trade.id}/close`, common);
    assert.equal(closed.status, 200, JSON.stringify(closed.data));
    assert.equal(Number(closed.data.trade.gross_pnl), 0);
    assert.ok(Number(closed.data.trade.realized_pnl) < 0);
    pnl += Number(closed.data.trade.realized_pnl);
    state = closed.data;
    const repeat = await call(`/api/trades/${trade.id}/close`, common);
    assert.equal(repeat.data.balance, state.balance);
  }
  assert.ok(Math.abs(25000 + pnl - Number(state.balance)) < .001);
  const rejected = await call("/api/trades", { ...common, side: "buy", quantity: 100000, expected_price: state.current_price });
  assert.equal(rejected.status, 400);
  const after = (await call("/api/auth/me")).data;
  assert.equal(Number(after.user.balance), Number(state.balance));
  console.log("PASS: Buy/Sell bid-ask execution, entry/exit fees, net P&L reconciles exactly to balance, repeat close does not charge twice, liquidity rejection is atomic.");
} finally {
  if (cookie) await call("/api/auth/logout", {});
  if (userId) { const result = await db.from("app_users").delete().eq("id", userId).eq("username", username); if (result.error) throw result.error; }
}
