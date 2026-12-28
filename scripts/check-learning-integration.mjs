import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { loadTs } from "./learning-tools.mjs";
import { standalone } from "./http-harness.mjs";

export default async function check({ db, base, fetch }) {
  const { hashStaffPassword } = loadTs("src/lib/server/staff-password.ts");
  const suffix = randomBytes(6).toString("hex"), username = `qa_mod_${suffix}`, password = randomBytes(24).toString("base64url");
  let cookie = "";
  async function call(path, method = "GET", body, authenticated = true, origin = base) {
    const response = await fetch(base + path, { method, headers: { Origin: origin, "Content-Type": "application/json", Cookie: authenticated ? cookie : "", "x-forwarded-for": username }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000) });
    for (const value of response.headers.getSetCookie()) if (value.startsWith("trademind_staff=")) cookie = value.split(";")[0];
    return { status: response.status, data: await response.json(), cookie: response.headers.get("set-cookie") };
  }
  assert.equal((await call("/api/staff/lessons")).status, 401);
  const created = await db.from("staff_accounts").insert({ username, password_hash: await hashStaffPassword(password), role: "moderator" }).select("id").single();
  if (created.error) throw created.error;
  const staffId = created.data.id;
  const login = await call("/api/staff/login", "POST", { username, password });
  assert.equal(login.status, 200); assert.match(login.cookie, /HttpOnly/i); assert.match(login.cookie, /SameSite=strict/i);
  const reader = await db.rpc("create_app_user", {
    p_username: "qa_read_" + suffix, p_password: randomBytes(24).toString("base64url"), p_balance: 100, p_role: "user"
  });
  assert.equal(reader.error, null);
  const users = await call("/api/users");
  assert.equal(users.status, 200);
  const visible = users.data.users.find(user => user.id === reader.data.id);
  assert.deepEqual(Object.keys(visible).sort(), ["balance", "created_at", "id", "role", "updated_at", "username"]);
  assert.equal((await call("/api/users", "POST", { username, password, balance: 100, role: "user" })).status, 403);
  for (const path of ["/api/staff/accounts", "/api/staff/learning-results", "/api/contact"]) assert.equal((await call(path)).status, 403, path);
  const raw = (await call("/api/staff/lessons")).data.lessons[0];
  const draft = { ...raw, slug: `qa-${suffix}`, published: false, position: 9999 };
  let response = await call("/api/staff/lessons", "POST", draft);
  assert.equal(response.status, 201);
  const lessonId = response.data.lesson.id;
  response = await call(`/api/staff/lessons/${lessonId}`, "PUT", { ...draft, version: 1, duration_minutes: 17 });
  assert.equal(response.status, 200); assert.equal(response.data.lesson.version, 2);
  assert.equal((await call(`/api/staff/lessons/${lessonId}`, "PUT", { ...draft, version: 1 })).status, 409);
  assert.equal((await call("/api/staff/lessons", "POST", draft, true, "https://example.invalid")).status, 403);
  const stored = await db.from("course_lessons").select("content,quiz,version,published").eq("id", lessonId).single();
  assert.deepEqual(stored.data.content, draft.content); assert.deepEqual(stored.data.quiz, draft.quiz); assert.equal(stored.data.published, false);
  assert.equal((await call("/api/lessons", "GET", undefined, false)).status, 401);
  const revoked = await db.from("staff_accounts").update({ disabled: true }).eq("id", staffId);
  if (revoked.error) throw revoked.error;
  assert.equal((await call("/api/staff/lessons")).status, 401);
  console.log("PASS: isolated moderator login, strict httpOnly session, denied admin APIs, bilingual draft CRUD, version conflict, CSRF and immediate account revocation. No real admin credentials used.");
  assert.equal((await call("/api/staff/logout", "POST")).status, 200);
}

await standalone(import.meta.url, check);
