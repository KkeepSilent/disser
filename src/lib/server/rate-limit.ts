import "server-only";
import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError } from "@/lib/server/staff-auth";

export function requestAddressHash(request: Request) {
  const address = request.headers.get(process.env.VERCEL ? "x-vercel-forwarded-for" : "x-forwarded-for")?.split(",")[0].trim() || "local";
  return createHash("sha256").update(address).digest("hex");
}

export async function enforceRequestLimit(request: Request, scope: string, limit: number, seconds = 60, message = "Слишком много запросов. Повторите через минуту.") {
  const { data, error } = await getSupabaseAdmin().rpc("take_request_slot", { p_key: `${scope}:${requestAddressHash(request)}`, p_limit: limit, p_seconds: seconds });
  if (error) throw error;
  if (!data) throw new HttpError(429, message);
}
