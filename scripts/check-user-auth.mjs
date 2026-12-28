import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { database } from "./learning-tools.mjs";

const base = "http://127.0.0.1:3000";
const db = database();
const suffix = randomBytes(5).toString("hex");
const users = [];
const edu = { cookie: "" }, first = { cookie: "" }, second = { cookie: "" };
async function call(path, method = "GET", body, jar = { cookie: "" }) {
  const response = await fetch(base + path, { method, redirect: "manual", headers: { Origin: base, Cookie: jar.cookie, "Content-Type": "application/json", "x-forwarded-for": `auth-${suffix}` }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000) });
  for (const header of response.headers.getSetCookie()) {
    const cookie = header.split(";")[0];
    if (cookie.startsWith("trademind_user=")) jar.cookie = cookie;
  }
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, data, location: response.headers.get("location"), headers: response.headers };
}
const hash = jar => createHash("sha256").update(jar.cookie.slice(jar.cookie.indexOf("=") + 1)).digest("hex");
try {
  const anonymous = await call("/");
  assert.ok(anonymous.location === "/login" || (anonymous.status === 200 && anonymous.data.includes("NEXT_REDIRECT") && anonymous.data.includes("/login")));
  assert.equal(anonymous.data.includes("Журнал сделок"), false);
  for (const path of ["/api/trades?scenario_id=uptrend-basics", "/api/market/live?scenario_id=uptrend-basics", "/api/auth/me", "/api/users"]) assert.equal((await call(path)).status, 401);
  assert.equal((await call("/api/simulations/restart", "POST", { scenario_id: "uptrend-basics" })).status, 401);
  assert.equal((await call("/api/auth/login", "POST", { username: "edu", password: "" })).status, 400);
  assert.equal((await call("/api/auth/login", "POST", { username: "edu", password: "incorrect" })).status, 401);
  const before = await db.from("app_users").select("balance").eq("username", "edu").single();
  if (before.error) throw Error(before.error.message);
  const login = await call("/api/auth/login", "POST", { username: "edu", password: "123" }, edu);
  assert.equal(login.status, 200);
  assert.equal(Number(login.data.user.balance), Number(before.data.balance));
  assert.equal(login.data.user.role, "user");
  assert.match(login.headers.get("set-cookie"), /HttpOnly/i);
  assert.match(login.headers.get("set-cookie"), /Max-Age=604800/i);
  assert.equal((await call("/api/users", "GET", undefined, edu)).status, 403);
  assert.equal((await call("/api/auth/me", "GET", undefined, edu)).data.user.username, "edu");
  assert.equal((await call("/", "GET", undefined, edu)).status, 200);
  const password = randomBytes(20).toString("base64url");
  for (const [index, jar, balance] of [[1, first, 2000], [2, second, 3500]]) {
    const username = `auth_${index}_${suffix}`;
    const result = await db.rpc("create_app_user", { p_username: username, p_password: password, p_balance: balance, p_role: "user" });
    if (result.error) throw Error(result.error.message);
    users.push(result.data.id);
    assert.equal((await call("/api/auth/login", "POST", { username, password }, jar)).status, 200);
  }
  let response = await call("/api/market/live?scenario_id=uptrend-basics", "GET", undefined, first);
  assert.equal(response.status, 200);
  const sessionId = response.data.session_id;
  response = await call("/api/market/live", "POST", { scenario_id: "uptrend-basics", session_id: sessionId, action: "pause" }, first);
  assert.equal(response.status, 200);
  const price = response.data.current_price;
  response = await call("/api/trades", "POST", { scenario_id: "uptrend-basics", session_id: sessionId, side: "buy", request_id: randomUUID(), quantity: 0.01, expected_price: price }, first);
  assert.equal(response.status, 201);
  const tradeId = response.data.trade.id;
  const firstBalance = response.data.balance;
  response = await call("/api/trades?scenario_id=uptrend-basics&username=edu", "GET", undefined, second);
  assert.equal(response.status, 200); assert.equal(Number(response.data.balance), 3500); assert.equal(response.data.trades.length, 0);
  const foreign = await call(`/api/trades/${tradeId}/close`, "POST", { scenario_id: "uptrend-basics", session_id: response.data.session_id }, second);
  assert.ok([400, 404, 409].includes(foreign.status));
  response = await call("/api/trades", "POST", { scenario_id: "uptrend-basics", session_id: sessionId, side: "buy", request_id: randomUUID(), quantity: 0.01, expected_price: price / 2 }, first);
  assert.equal(response.status, 409);
  let result = await db.from("app_sessions").update({ expires_at: new Date(Date.now() + 2 * 86400000).toISOString() }).eq("token_hash", hash(first));
  if (result.error) throw Error(result.error.message);
  response = await call("/api/market/live?scenario_id=uptrend-basics", "GET", undefined, first);
  assert.equal(response.status, 200); assert.equal(response.data.balance, firstBalance);
  assert.match(response.headers.get("set-cookie"), /Max-Age=604800/i);
  assert.equal(response.data.session_renewed, undefined);
  response = await call("/api/market/live?scenario_id=uptrend-basics", "GET", undefined, first);
  assert.equal(response.headers.get("set-cookie"), null);
  result = await db.from("app_sessions").update({ expires_at: new Date(Date.now() - 60000).toISOString() }).eq("token_hash", hash(second));
  if (result.error) throw Error(result.error.message);
  assert.equal((await call("/api/auth/me", "GET", undefined, second)).status, 401);
  assert.equal((await call("/api/trades?scenario_id=uptrend-basics", "GET", undefined, second)).status, 401);
  const old = { cookie: first.cookie };
  assert.equal((await call("/api/auth/logout", "POST", undefined, first)).status, 200);
  assert.equal((await call("/api/trades?scenario_id=uptrend-basics", "GET", undefined, old)).status, 401);
  console.log("PASS: login gate, required password, edu/123, preserved balance, httpOnly cookie, 7-day rolling TTL, isolated accounts/trades, stale-price guard, expiry and logout revocation.");
} finally {
  for (const jar of [edu, first, second]) if (jar.cookie) await call("/api/auth/logout", "POST", undefined, jar);
  for (const id of users) { const result = await db.from("app_users").delete().eq("id", id); if (result.error) throw Error(result.error.message); }
}
