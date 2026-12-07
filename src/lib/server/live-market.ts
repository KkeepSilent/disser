import "server-only";
import { NextResponse } from "next/server";
import { scenarios } from "@/data/scenarios";
import { getDemoBalance } from "@/lib/server/auth";
import { generateMarketPath } from "@/lib/server/price-path";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

type LiveInput = {
  scenario_id?: unknown;
  session_id?: unknown;
  action?: unknown;
  candle_ticks?: unknown;
  quantity?: unknown;
  stop_loss?: unknown;
  expected_price?: unknown;
  trade_id?: unknown;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function liveResponse(input: LiveInput, action = "get") {
  const scenario = scenarios.find((item) => item.id === input.scenario_id);
  if (!scenario) return NextResponse.json({ error: "Сценарий не найден." }, { status: 400 });
  const sessionId = typeof input.session_id === "string" && uuid.test(input.session_id) ? input.session_id : null;
  if (action !== "get" && !sessionId) return NextResponse.json({ error: "Обновите экран: сеанс не найден." }, { status: 409 });
  const tradeId = typeof input.trade_id === "string" && uuid.test(input.trade_id) ? input.trade_id : null;
  if (action === "close" && !tradeId) return NextResponse.json({ error: "Сделка не найдена." }, { status: 400 });
  const quantity = Number(input.quantity);
  const stop = input.stop_loss === null || input.stop_loss === undefined || input.stop_loss === "" ? null : Number(input.stop_loss);
  const expected = Number(input.expected_price);
  if (["buy", "sell"].includes(action) && (!Number.isFinite(quantity) || quantity < 0.01 || quantity > 1e9
    || !Number.isFinite(expected) || expected <= 0 || (stop !== null && (!Number.isFinite(stop) || stop <= 0)))) {
    return NextResponse.json({ error: "Проверьте размер позиции, текущую цену и стоп-лосс." }, { status: 400 });
  }
  const proposal = !sessionId || action === "restart" ? generateMarketPath(scenario) : null;
  const { data, error } = await getSupabaseAdmin().rpc("get_live_state", {
    p_username: (process.env.DEMO_USERNAME?.trim() || "edu").toLowerCase(),
    p_scenario_id: scenario.id,
    p_initial_balance: getDemoBalance(),
    p_prices: proposal?.prices ?? null,
    p_volumes: proposal?.volumes ?? null,
    p_action: action,
    p_session_id: sessionId,
    p_candle_ticks: action === "speed" ? Number(input.candle_ticks) : null,
    p_asset: scenario.asset,
    p_quantity: ["buy", "sell"].includes(action) ? quantity : null,
    p_stop: ["buy", "sell"].includes(action) ? stop : null,
    p_expected_price: ["buy", "sell"].includes(action) ? expected : null,
    p_trade_id: tradeId
  });
  if (error) {
    return NextResponse.json({ error: error.message, needs_initialization: error.code === "P0002" }, {
      status: error.code === "40001" || error.code === "P0002" || error.message.includes("Недостаточно") ? 409 : 400,
      headers: { "Cache-Control": "no-store" }
    });
  }
  return NextResponse.json(data, { status: ["buy", "sell"].includes(action) ? 201 : 200, headers: { "Cache-Control": "no-store" } });
}
