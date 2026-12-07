import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { digestToken, isLocalRequest } from "@/lib/server/staff-auth";

export async function learnerHash(request: Request, create = false) {
  const store = await cookies();
  let token = store.get("trademind_learner")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (!create) return null;
    token = randomBytes(32).toString("hex");
    const local = isLocalRequest(request);
    store.set("trademind_learner", token, { httpOnly: true, sameSite: "lax", secure: !local, path: "/", maxAge: 365 * 86400 });
  }
  return digestToken(token);
}
