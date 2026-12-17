import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { database, loadTs } from "./learning-tools.mjs";

const db = database();
const { data: existing, error } = await db.from("staff_accounts").select("id").eq("role", "admin").limit(1).maybeSingle();
if (error) throw Error(error.message);
if (existing) {
  console.log("Administrator already exists in Supabase. To change its password, use /admin → Change my password. The local credentials file is only the initial handoff; editing it does not change the database.");
} else {
  const password = randomBytes(24).toString("base64url");
  const { hashStaffPassword } = loadTs("src/lib/server/staff-password.ts");
  const password_hash = await hashStaffPassword(password);
  fs.mkdirSync(".local", { recursive: true });
  const file = ".local/admin-credentials.json";
  if (fs.existsSync(file)) throw Error("A credentials file already exists; refusing to overwrite it.");
  const { error: saveError } = await db.from("staff_accounts").insert({ username: "admin", password_hash, role: "admin" });
  if (saveError) throw Error(saveError.message);
  fs.writeFileSync(file, JSON.stringify({ username: "admin", password, login: "http://127.0.0.1:3000/admin/login" }, null, 2), { flag: "wx", mode: 0o600 });
  console.log("Administrator created. Credentials saved locally to .local/admin-credentials.json; no password was printed.");
}
