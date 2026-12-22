import { createHash, randomBytes } from "node:crypto";
import { matchesSecret } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export async function POST(request: Request) {
  if (!matchesSecret(request.headers.get("x-telegram-bot-api-secret-token"), process.env.TELEGRAM_WEBHOOK_SECRET))
    return new Response(null, { status: 403 });
  const { message } = await request.json();
  if (message?.chat?.type !== "private" || message.from?.id !== message.chat.id ||
      !Number.isSafeInteger(message.chat.id) || !Number.isSafeInteger(message.message_id) ||
      !/^\/(start|link)(?:\s|$)/.test(message.text ?? "")) return new Response(null);
  const db = getSupabaseAdmin();
  const slot = await db.rpc("take_request_slot", { p_key: `telegram-issue:${message.chat.id}`, p_limit: 5, p_seconds: 600 });
  if (slot.error) return new Response(null, { status: 503 });
  const reply = (text: string) => Response.json({ method: "sendMessage", chat_id: message.chat.id, text, protect_content: true });
  if (!slot.data) return reply("Повторите через 10 минут.");
  const code = randomBytes(6).toString("hex").toUpperCase();
  const result = await db.rpc("telegram_issue", { p_chat: message.chat.id, p_message: message.message_id,
    p_hash: createHash("sha256").update(code).digest("hex") });
  if (result.error) return new Response(null, { status: 503 });
  if (!result.data) return new Response(null);
  return reply(`Код для настроек личного аккаунта MarketLab: ${code}\nДействует 10 минут.`);
}
