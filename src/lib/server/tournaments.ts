import "server-only";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError } from "@/lib/server/staff-auth";
export async function tournamentRpc(name: string, values: Record<string, unknown>) {
  const { data, error } = await getSupabaseAdmin().rpc(name, values);
  if (error) {
    const status = error.code === "P0401" ? 401 : error.code === "P0403" ? 403 : error.code === "P0002" ? 404 : error.code === "P0409" ? 409 : error.code === "22023" ? 400 : 500;
    throw new HttpError(status, status < 500 ? error.message : "Не удалось выполнить запрос.");
  }
  return data;
}
export function tournamentId(id: string) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) throw new HttpError(400, "Турнир не найден.");
  return id;
}
