import { createHash } from "node:crypto";
import { requireUser } from "@/lib/server/auth";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { storageAssets } from "@/lib/storage";

async function personalAccount() {
  const user = await requireUser();
  if (!user) throw new HttpError(401, "Требуется вход.");
  if (user.username === (process.env.DEMO_USERNAME?.trim() || "edu").toLowerCase()) throw new HttpError(403, "Требуется личный аккаунт.");
  return user.id;
}

export async function GET() {
  try {
    const id = await personalAccount();
    const result = await getSupabaseAdmin().from("telegram_chats").select("weekly,alerts,tournaments,tracked").eq("user_id", id).maybeSingle();
    if (result.error) throw result.error;
    return json({ linked: Boolean(result.data), ...result.data });
  } catch (error) { return staffError(error); }
}

export async function PATCH(request: Request) {
  try {
    sameOrigin(request);
    const id = await personalAccount();
    const { weekly, alerts, tournaments, tracked } = await request.json();
    if (![weekly, alerts, tournaments].every(v => typeof v === "boolean") || !Array.isArray(tracked) ||
      tracked.length > storageAssets.length || !tracked.every(s => storageAssets.some(asset => asset.symbol === s)))
      throw new HttpError(400, "Проверьте настройки.");
    const result = await getSupabaseAdmin().from("telegram_chats").update({ weekly, alerts, tournaments, tracked })
      .eq("user_id", id).select("user_id").maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new HttpError(409, "Привяжите Telegram.");
    return json({ linked: true, weekly, alerts, tournaments, tracked });
  } catch (error) { return staffError(error); }
}

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const id = await personalAccount();
    const db = getSupabaseAdmin();
    await enforceRequestLimit(request, "telegram-confirm", 20, 600);
    const slot = await db.rpc("take_request_slot", { p_key: `telegram-confirm-user:${id}`, p_limit: 5, p_seconds: 600 });
    if (slot.error) throw slot.error;
    if (!slot.data) throw new HttpError(429, "Повторите через 10 минут.");
    const { code } = await request.json();
    if (typeof code !== "string" || !/^[a-f0-9]{12}$/i.test(code)) throw new HttpError(400, "Проверьте код.");
    const result = await db.rpc("telegram_confirm", { p_user: id, p_hash: createHash("sha256").update(code.toUpperCase()).digest("hex") });
    if (result.error) throw result.error;
    if (!result.data) throw new HttpError(409, "Не удалось привязать аккаунт. Проверьте код и текущую привязку.");
    return json({ linked: true });
  } catch (error) { return staffError(error); }
}

export async function DELETE(request: Request) {
  try {
    sameOrigin(request);
    const id = await personalAccount();
    const result = await getSupabaseAdmin().from("telegram_chats").update({ user_id: null, code_hash: null }).eq("user_id", id);
    if (result.error) throw result.error;
    return json({ linked: false });
  } catch (error) { return staffError(error); }
}
