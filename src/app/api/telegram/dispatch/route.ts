import { matchesSecret } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { refreshStorageQuotes } from "@/lib/server/storage";

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !matchesSecret(request.headers.get("authorization"), `Bearer ${secret}`))
    return new Response(null, { status: 403 });
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return new Response(null, { status: 503 });
  const db = getSupabaseAdmin();
  if (await refreshStorageQuotes()) {
    const result = await db.rpc("telegram_market_events");
    if (result.error) return new Response(null, { status: 503 });
  }
  const batch = await db.rpc("telegram_claim");
  if (batch.error) return new Response(null, { status: 503 });
  type Delivery = { id: number; chat: number; user_id: string; kind: "weekly" | "alerts" | "tournaments"; body: string };
  for (const item of (batch.data ?? []) as Delivery[]) {
    const live = await db.from("telegram_chats").select("user_id").eq("telegram_id", item.chat)
      .eq("user_id", item.user_id).eq(item.kind, true).maybeSingle();
    if (live.error) return new Response(null, { status: 503 });
    if (!live.data) continue;
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: item.chat, text: item.body }), signal: AbortSignal.timeout(5000)
    }).catch(() => null);
    if (!response) continue;
    if (response.ok || response.status === 403 || response.status === 400) {
      const saved = await db.from("telegram_delivery").update({ next_try: null }).eq("id", item.id);
      if (saved.error) return new Response(null, { status: 503 });
    }
  }
  return new Response(null, { status: 204 });
}
