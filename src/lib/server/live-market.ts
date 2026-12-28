import "server-only";
import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { scenarios } from "@/data/scenarios";
import { getSessionToken, hashSessionToken, setSessionCookie, unauthorized } from "@/lib/server/auth";
import { isSameOrigin } from "@/lib/server/staff-auth";
import { generateMarketPath } from "@/lib/server/price-path";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { requestAddressHash } from "@/lib/server/rate-limit";

type LiveInput = {
  scenario_id?: unknown;
  session_id?: unknown;
  action?: unknown;
  candle_ticks?: unknown;
  quantity?: unknown;
  stop_loss?: unknown;
  expected_price?: unknown;
  trade_id?: unknown;
  lesson_id?: unknown;
  entry_reason?: unknown;
  request_id?: unknown;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function liveResponse(input: LiveInput, action = "get", request: Request) {
  const token = await getSessionToken();
  if (!token) return unauthorized();
  if (request.method !== "GET" && !isSameOrigin(request)) return NextResponse.json({ error: "Запрос с другого сайта запрещён." }, { status: 403 });
  if (!input || typeof input !== "object") return NextResponse.json({ error: "Некорректный запрос." }, { status: 400 });
  const scenario = scenarios.find((item) => item.id === input.scenario_id);
  if (!scenario) return NextResponse.json({ error: "Сценарий не найден." }, { status: 400 });
  const sessionId = typeof input.session_id === "string" && uuid.test(input.session_id) ? input.session_id : null;
  if (action !== "get" && !sessionId) return NextResponse.json({ error: "Обновите экран: сеанс не найден." }, { status: 409 });
  const tradeId = typeof input.trade_id === "string" && uuid.test(input.trade_id) ? input.trade_id : null;
  const lessonId = typeof input.lesson_id === "string" && uuid.test(input.lesson_id) ? input.lesson_id : null;
  if (input.lesson_id && !lessonId) return NextResponse.json({ error: "Урок не найден." }, { status: 400 });
  if (action === "close" && !tradeId) return NextResponse.json({ error: "Сделка не найдена." }, { status: 400 });
  const opening = action === "buy" || action === "sell";
  const requestId = typeof input.request_id === "string" && uuid.test(input.request_id) ? input.request_id : null;
  if (opening && !requestId) return NextResponse.json({ error: "Некорректный идентификатор запроса." }, { status: 400 });
  if (opening && input.entry_reason !== undefined && input.entry_reason !== null && (typeof input.entry_reason !== "string" || input.entry_reason.length > 1000)) return NextResponse.json({ error: "Некорректный план сделки." }, { status: 400 });
  const quantity = typeof input.quantity === "number" ? input.quantity : NaN;
  const stop = input.stop_loss === null || input.stop_loss === undefined ? null : typeof input.stop_loss === "number" ? input.stop_loss : NaN;
  const expected = typeof input.expected_price === "number" ? input.expected_price : NaN;
  if (["buy", "sell"].includes(action) && (!Number.isFinite(quantity) || quantity < 0.01 || quantity > 1e9
    || !Number.isFinite(expected) || expected <= 0 || (stop !== null && (!Number.isFinite(stop) || stop <= 0)))) {
    return NextResponse.json({ error: "Проверьте размер позиции, текущую цену и стоп-лосс." }, { status: 400 });
  }
  if (["buy", "sell"].includes(action) && stop !== null && (action === "buy" ? stop >= expected : stop <= expected)) return NextResponse.json({ error: action === "buy" ? "Для Buy стоп-лосс должен быть ниже цены входа." : "Для Sell стоп-лосс должен быть выше цены входа." }, { status: 400 });
  if (action === "speed" && (typeof input.candle_ticks !== "number" || ![1, 3, 5, 15].includes(input.candle_ticks))) return NextResponse.json({ error: "Выберите длительность свечи: 1, 3, 5 или 15 секунд." }, { status: 400 });
  if (["buy", "sell", "close"].includes(action)) await new Promise(resolve => setTimeout(resolve, randomInt(250, 501)));
  const proposal = !sessionId || action === "restart" ? generateMarketPath(scenario) : null;
  const { data, error } = opening ? await getSupabaseAdmin().rpc("open_learning_trade", {
    p_token_hash: hashSessionToken(token),
    p_scenario_id: scenario.id,
    p_action: action,
    p_session_id: sessionId,
    p_asset: scenario.asset,
    p_quantity: quantity,
    p_stop: stop,
    p_expected_price: expected,
    p_rate_key: requestAddressHash(request),
    p_lesson_id: lessonId,
    p_entry_reason: typeof input.entry_reason === "string" ? input.entry_reason : null,
    p_request_id: requestId
  }) : await getSupabaseAdmin().rpc("get_learning_live_state", {
    p_token_hash: hashSessionToken(token),
    p_scenario_id: scenario.id,
    p_prices: proposal?.prices ?? null,
    p_volumes: proposal?.volumes ?? null,
    p_action: action,
    p_session_id: sessionId,
    p_candle_ticks: action === "speed" ? Number(input.candle_ticks) : null,
    p_asset: scenario.asset,
    p_quantity: ["buy", "sell"].includes(action) ? quantity : null,
    p_stop: ["buy", "sell"].includes(action) ? stop : null,
    p_expected_price: ["buy", "sell"].includes(action) ? expected : null,
    p_trade_id: tradeId,
    p_rate_key: new URL(request.url).pathname.startsWith("/api/trades") ? requestAddressHash(request) : null,
    p_lesson_id: lessonId,
    p_entry_reason: typeof input.entry_reason === "string" ? input.entry_reason : null
  });
  if (error) {
    if (error.code === "P0401") return unauthorized();
    if (!error.code || /fetch failed|abort|timeout/i.test(error.message)) return NextResponse.json({ error: "Соединение с сервером временно недоступно." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    return NextResponse.json({ error: error.message, needs_initialization: error.code === "P0002" }, {
      status: error.code === "P0403" ? 403 : ["40001", "P0409", "P0002"].includes(error.code) || error.message.includes("Недостаточно") ? 409 : 400,
      headers: { "Cache-Control": "no-store" }
    });
  }
  if (data.api_error) return NextResponse.json({ error: data.api_error, needs_initialization: data.api_code === "P0002" }, { status: data.api_code === "P0403" ? 403 : data.api_status, headers: { "Cache-Control": "no-store", ...(data.api_status === 429 ? { "Retry-After": "60" } : {}) } });
  if (data.session_renewed) await setSessionCookie(token, request);
  const state = { ...data };
  delete state.session_renewed;
  return NextResponse.json(state, { status: opening && !data.replayed ? 201 : 200, headers: { "Cache-Control": "no-store" } });
}
