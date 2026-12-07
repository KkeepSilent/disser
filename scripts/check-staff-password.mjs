import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { database, loadTs } from "./learning-tools.mjs";

// Only temporary moderators are modified; the real administrator is never reset.
const db = database();
const { hashStaffPassword, verifyStaffPassword } = loadTs("src/lib/server/staff-password.ts");
const base = "http://127.0.0.1:3000";
const suffix = randomBytes(6).toString("hex");
const username = `test_pwd_${suffix}`;
const oldPassword = randomBytes(24).toString("base64url");
const newPassword = randomBytes(24).toString("base64url");
const oldHash = await hashStaffPassword(oldPassword);
const jar = { cookie: "" }, otherSession = { cookie: "" }, fresh = { cookie: "" };
let id;
async function call(path, body, session = { cookie: "" }, origin = base) {
  const response = await fetch(base + path, {
    method: body === undefined ? "GET" : "POST", signal: AbortSignal.timeout(20000),
    headers: { Origin: origin, "Content-Type": "application/json", Cookie: session.cookie, "x-forwarded-for": `test-pwd-${suffix}` },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  for (const cookie of response.headers.getSetCookie()) session.cookie = cookie.split(";")[0];
  return { status: response.status, data: await response.json() };
}
const { data: owner, error: ownerError } = await db.from("staff_accounts").select("id,password_hash").eq("role", "admin").single();
if (ownerError) throw Error(ownerError.message);
try {
  const created = await db.from("staff_accounts").insert({ username, password_hash: oldHash, role: "moderator" }).select("id").single();
  if (created.error) throw Error(created.error.message);
  id = created.data.id;
  const change = { currentPassword: oldPassword, newPassword, confirmPassword: newPassword };
  assert.equal((await call("/api/staff/password", change)).status, 401);
  assert.equal((await call("/api/staff/login", { username, password: oldPassword }, jar)).status, 200);
  assert.equal((await call("/api/staff/login", { username, password: oldPassword }, otherSession)).status, 200);
  const dashboard = await fetch(base + "/admin", { headers: { Cookie: jar.cookie }, signal: AbortSignal.timeout(20000) });
  assert.equal(dashboard.status, 200);
  const html = await dashboard.text();
  assert.ok(html.includes("Сменить мой пароль") && html.includes('name="currentPassword"') && html.includes('name="confirmPassword"'));
  const revokedCookie = jar.cookie;
  assert.equal((await call("/api/staff/password", change, jar, "https://example.invalid")).status, 403);
  assert.equal((await call("/api/staff/password", { ...change, newPassword: "123", confirmPassword: "123" }, jar)).status, 400);
  assert.equal((await call("/api/staff/password", { ...change, confirmPassword: "mismatch" }, jar)).status, 400);
  assert.equal((await call("/api/staff/password", { ...change, newPassword: oldPassword, confirmPassword: oldPassword }, jar)).status, 400);
  assert.equal((await call("/api/staff/password", { ...change, currentPassword: "wrong" }, jar)).status, 401);
  const unchanged = await db.from("staff_accounts").select("password_hash").eq("id", id).single();
  assert.equal(unchanged.data.password_hash, oldHash);
  assert.equal((await call("/api/staff/password", { ...change, staffId: owner.id }, jar)).status, 200);
  assert.equal(jar.cookie, "trademind_staff=");
  assert.equal((await call("/api/staff/lessons", undefined, otherSession)).status, 401);
  assert.equal((await call("/api/staff/lessons", undefined, { cookie: revokedCookie })).status, 401);
  const sessionCount = await db.from("staff_sessions").select("token_hash", { count: "exact", head: true }).eq("staff_id", id);
  assert.equal(sessionCount.count, 0);
  assert.equal((await call("/api/staff/login", { username, password: oldPassword })).status, 401);
  assert.equal((await call("/api/staff/login", { username, password: newPassword }, fresh)).status, 200);
  assert.equal((await call("/api/staff/lessons", undefined, fresh)).status, 200);
  const saved = await db.from("staff_accounts").select("password_hash,role").eq("id", id).single();
  assert.equal(await verifyStaffPassword(newPassword, saved.data.password_hash), true);
  assert.equal(await verifyStaffPassword(oldPassword, saved.data.password_hash), false);
  assert.equal(saved.data.role, "moderator");
  const invalidHash = await db.rpc("change_staff_password", {
    p_token_hash: createHash("sha256").update(fresh.cookie.split("=")[1]).digest("hex"),
    p_expected_hash: saved.data.password_hash, p_new_hash: "invalid"
  });
  assert.ok(invalidHash.error);
  assert.equal((await call("/api/staff/lessons", undefined, fresh)).status, 200);
  // A login that verified the old hash before rotation cannot create a late session.
  const staleLogin = await db.rpc("create_staff_session", { p_staff_id: id, p_password_hash: oldHash, p_token_hash: randomBytes(32).toString("hex") });
  assert.ifError(staleLogin.error); assert.equal(staleLogin.data, false);
  const staleChange = await db.rpc("change_staff_password", { p_token_hash: createHash("sha256").update(revokedCookie.split("=")[1]).digest("hex"), p_expected_hash: oldHash, p_new_hash: oldHash });
  assert.ifError(staleChange.error); assert.equal(staleChange.data, false);
  const ownerAfter = await db.from("staff_accounts").select("password_hash").eq("id", owner.id).single();
  assert.equal(ownerAfter.data.password_hash, owner.password_hash);
  console.log("PASS: central password hash updated, old password rejected, all old sessions revoked, new login works, CSRF/current password/strength/confirmation checked, account ownership enforced, stale login blocked. Real administrator unchanged.");
} finally {
  if (id) {
    const cleanup = await db.from("staff_accounts").delete().eq("id", id).eq("username", username).eq("role", "moderator");
    if (cleanup.error) throw Error(cleanup.error.message);
    await db.from("staff_login_limits").delete().in("key_hash", [
      createHash("sha256").update(`user:${username}`).digest("hex"),
      createHash("sha256").update(`ip:test-pwd-${suffix}`).digest("hex"),
      createHash("sha256").update(`password:${id}`).digest("hex")
    ]);
  }
}
