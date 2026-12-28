"use client";
import { executionCosts, markedPositionPnl, type Execution } from "@/lib/execution-costs";
import { formatMoney as formatUsd } from "@/lib/format";
import { localeOf } from "@/lib/translations";
import { ContentPreview } from "@/components/ContentPreview";

import { useLanguage } from "@/components/LanguageProvider";
import { MentorPanel } from "@/components/MentorPanel";
import { TradingTerms } from "@/components/TradingTerms";
import dynamic from "next/dynamic";
const TradingChart = dynamic(() => import("@/components/TradingChart").then(module => module.TradingChart), { ssr: false, loading: () => <div className="min-h-[400px] animate-pulse rounded-lg bg-paper" /> });
import Link from "next/link";

import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDown, ArrowUp, LoaderCircle, PlayCircle } from "lucide-react";
import { scenarios } from "@/data/scenarios";
import { analyzeTrade } from "@/lib/mentor";
import { getChartScale } from "@/lib/chart";
import type { Language } from "@/lib/translations";
import type { Candle, MentorFeedback, Trade, TradeSide } from "@/lib/types";
import type { AccountDashboard } from "@/lib/account";
import { usePreferences } from "@/components/PreferencesProvider";
import { refreshMilliseconds } from "@/lib/preferences";
import { isDefinitiveScenarioOrderRejection, isScenarioOrderReceipt, parsePendingScenarioOrder, scenarioOrderStorageKey, type ScenarioOrder } from "@/lib/scenario-order";

const JOURNAL_PAGE_SIZE = 5;

type StoredTrade = Execution & {
  id: string;
  user_id: string;
  scenario_id: string;
  session_id?: string | null;
  asset_symbol: string;
  side: TradeSide;
  entry_price: number | string;
  stop_loss: number | string | null;
  risk_percent: number | string;
  status: "open" | "closed" | "cancelled";
  exit_price: number | string | null;
  created_at: string;
  closed_at: string | null;
};

type SimulatorProps = {
  notes?: Promise<import("@/lib/classes").TradeNote[]>;
  feedback: MentorFeedback[];
  userId: string;
  balance: number;
  onBalanceChange: (balance: number) => void;
  onFeedback: (feedback: MentorFeedback[]) => void;
  practiceLessonId?: string;
  initialRewards?: AccountDashboard["daily_rewards"];
};

type LiveState = {
  scenario_id: string;
  session_id: string;
  candles: Candle[];
  forming_candle: Candle;
  current_price: number;
  current_tick: number;
  total_ticks: number;
  candle_index: number;
  total_candles: number;
  candle_ticks: number;
  paused: boolean;
  status: "active" | "completed";
  snapshot_at: string;
  balance: number;
  trades: StoredTrade[];
  trade?: StoredTrade;
  practice_completed?: boolean;
  execution_terms?: { fee_rate: number; spread_bps: number; max_slippage_bps: number; liquidity_quantity: number; max_notional: number };
};

export function Simulator({ userId, balance, feedback, onBalanceChange, onFeedback, practiceLessonId, initialRewards, notes }: SimulatorProps) {
  const { t, language, formatMoney, formatPercent, formatSignedMoney } = useLanguage();
  const { preferences } = usePreferences();
  const pollMilliseconds = refreshMilliseconds(preferences.refresh_interval);
  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const [rewards, setRewards] = useState<AccountDashboard["daily_rewards"]>(initialRewards ?? []);
  useEffect(() => {
    if (initialRewards) { setRewards(initialRewards); return; }
    const controller = new AbortController();
    void fetch("/api/account/daily-rewards", { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (response.ok) setRewards((await response.json()).daily_rewards);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [userId, initialRewards]);
  const [quantity, setQuantity] = useState("");
  const [quantityEdited, setQuantityEdited] = useState(false);
  const [stopLoss, setStopLoss] = useState("");
  const [entryReason, setEntryReason] = useState("");
  const [live, setLive] = useState<LiveState | null>(null);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [pendingOrder, setPendingOrder] = useState<ScenarioOrder | null>(null);
  const [orderReady, setOrderReady] = useState(false);
  const [closingTradeIds, setClosingTradeIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [networkError, setNetworkError] = useState("");
  const [notice, setNotice] = useState("");
  const [journalPage, setJournalPage] = useState(1);
  const mutation = useRef(false);
  useEffect(() => {
    try { setPendingOrder(parsePendingScenarioOrder(window.sessionStorage.getItem(scenarioOrderStorageKey(userId)))); }
    catch { setPendingOrder(null); }
    setOrderReady(true);
  }, [userId]);
  function rememberOrder(order: ScenarioOrder) {
    // Store before sending. A reload retains the exact request, not the latest quote.
    try { window.sessionStorage.setItem(scenarioOrderStorageKey(userId), JSON.stringify(order)); }
    catch { /* The in-memory key still protects retries in this mounted screen. */ }
    setPendingOrder(order);
  }
  function forgetOrder(requestId: string) {
    // A response can arrive after this component was remounted. Never clear a
    // different, more recent pending request saved by the new screen.
    try {
      const key = scenarioOrderStorageKey(userId);
      if (parsePendingScenarioOrder(window.sessionStorage.getItem(key))?.request_id === requestId) window.sessionStorage.removeItem(key);
    } catch { /* The in-memory state is sufficient in this mounted screen. */ }
    setPendingOrder(current => current?.request_id === requestId ? null : current);
  }
  const session = useRef("");
  const lastSnapshot = useRef(0);
  const pollController = useRef<AbortController | null>(null);
  const scenario = scenarios.find((item) => item.id === scenarioId) ?? scenarios[0];
  const hasSnapshot = live?.scenario_id === scenarioId;
  const sessionId = hasSnapshot ? live.session_id : "";
  const candleIndex = hasSnapshot ? live.candle_index : 0;
  const currentCandle = hasSnapshot ? live.forming_candle : { time: "—", open: 1, high: 1, low: 1, close: 1, volume: 0 };
  const currentPrice = hasSnapshot ? live.current_price : 0;
  const visibleCandles = useMemo(() => hasSnapshot ? live.candles.slice(-120) : [], [hasSnapshot, live]);
  const visibleTrades = hasSnapshot ? live.trades : [];
  const pageCount = Math.max(1, Math.ceil(visibleTrades.length / JOURNAL_PAGE_SIZE));
  const currentPage = Math.min(journalPage, pageCount);
  const pageStart = (currentPage - 1) * JOURNAL_PAGE_SIZE;
  const pageTrades = visibleTrades.slice(pageStart, pageStart + JOURNAL_PAGE_SIZE);
  const openTrades = visibleTrades.filter((trade) => trade.status === "open");
  const parsedQuantity = Number(quantity);
  const parsedStop = stopLoss.trim() ? Number(stopLoss) : null;
  const notional = parsedQuantity * currentPrice;
  const estimatedFee = notional * (live?.execution_terms?.fee_rate ?? .001);
  const estimatedDebit = notional * 1.0015;
  const liquidityError = live?.execution_terms && Number.isFinite(parsedQuantity) && (parsedQuantity > live.execution_terms.liquidity_quantity || notional > live.execution_terms.max_notional) ? "Превышен учебный лимит ликвидности. Уменьшите количество." : null;
  const chartScale = getChartScale(visibleCandles, currentPrice || 1, openTrades);
  const stopExamples = `${t("Стоп")} Buy: ${formatQuote(currentPrice * 0.98, language)} (${t("ниже входа")}) · ${t("Стоп")} Sell: ${formatQuote(currentPrice * 1.02, language)} (${t("выше входа")})`;
  const quantityError = !quantity.trim() || !Number.isFinite(parsedQuantity) || parsedQuantity < 0.01 || parsedQuantity > 1e9
    ? "Размер позиции должен быть от 0.01 до 1 000 000 000." : null;
  const fundsError = !quantityError && estimatedDebit > balance
    ? `Недостаточно средств: нужно ${formatMoney(estimatedDebit)}, доступно ${formatMoney(balance)}.` : null;
  const stopValueError = parsedStop !== null && (!Number.isFinite(parsedStop) || parsedStop <= 0)
    ? "Стоп-лосс должен быть положительным числом." : null;
  const buyStopError = parsedStop !== null && !stopValueError && parsedStop >= currentPrice ? "Для Buy стоп-лосс должен быть ниже цены входа." : null;
  const sellStopError = parsedStop !== null && !stopValueError && parsedStop <= currentPrice ? "Для Sell стоп-лосс должен быть выше цены входа." : null;
  const marketFinished = hasSnapshot && live.status === "completed";
  const practiceRisk = balance > 0 && parsedStop !== null ? ((Math.abs(currentPrice - parsedStop) + currentPrice * .0004) * parsedQuantity + Math.round(estimatedFee * 100) / 100 + Math.round(parsedStop * parsedQuantity * .001 * 100) / 100) / balance * 100 : Infinity;
  const practiceError = practiceLessonId ? entryReason.trim().length < 10 ? "Запишите причину входа: минимум 10 символов." : parsedStop === null ? "Для учебной практики задайте стоп-лосс." : practiceRisk > 3 ? "Учебный риск с издержками выше 3%. Уменьшите количество или расстояние до стопа." : null : null;
  const tradeDisabled = !orderReady || Boolean(pendingOrder) || !hasSnapshot || !connected || loading || pending || closingTradeIds.length > 0 || marketFinished || Boolean(practiceError || quantityError || fundsError || liquidityError || !userId || stopValueError);
  const tradeReason = loading ? "" : !connected ? "Нет свежих данных. Ожидаем соединения…" : marketFinished ? "Сеанс завершён." : quantityError ?? fundsError ?? liquidityError ?? practiceError;

  const applyState = useCallback((data: LiveState) => {
    const timestamp = Date.parse(data.snapshot_at);
    if (!Number.isFinite(timestamp) || timestamp < lastSnapshot.current) return;
    if (!data.session_id || !data.forming_candle || !Array.isArray(data.candles) || !Array.isArray(data.trades)) throw new Error("Сервер не вернул состояние рынка.");
    lastSnapshot.current = timestamp;
    if (session.current !== data.session_id) setJournalPage(1);
    session.current = data.session_id;
    setLive(data);
    onBalanceChange(Number(data.balance));
    setConnected(true);
    setNetworkError("");
    setLoading(false);
  }, [onBalanceChange]);

  useEffect(() => {
    let inFlight = false;
    let disposed = false;
    session.current = "";
    lastSnapshot.current = 0;
    setLive(null);
    setLoading(true);
    setConnected(false);
    async function poll() {
      if (inFlight || mutation.current || disposed) return;
      inFlight = true;
      const controller = new AbortController();
      let needsInitialization = false;
      pollController.current = controller;
      try {
        const params = new URLSearchParams({ scenario_id: scenarioId });
        if (practiceLessonId) params.set("lesson_id", practiceLessonId);
        if (session.current) params.set("session_id", session.current);
        const response = await fetch(`/api/market/live?${params}`, { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (response.status === 401) { window.location.replace("/login"); return null; }
        const data = await response.json();
        if (disposed || controller.signal.aborted) return;
        if (!response.ok) {
          needsInitialization = data.needs_initialization === true;
          throw new Error(data.error ?? "Нет данных рынка.");
        }
        if (!disposed && !controller.signal.aborted && !mutation.current) applyState(data);
      } catch (requestError) {
        if (!disposed && !controller.signal.aborted) {
          setConnected(false);
          const msg = requestError instanceof Error ? requestError.message : "Нет данных рынка.";
          needsInitialization ||= msg.includes("Сеанс не найден") || msg.includes("Требуется новый путь");
          if (needsInitialization) {
            session.current = "";
            lastSnapshot.current = 0;
            setLive(null);
          }
          setLoading(needsInitialization);
          setNetworkError(msg);
        }
      } finally {
        inFlight = false;
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), pollMilliseconds);
    const onVisible = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      clearInterval(timer);
      pollController.current?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [scenarioId, userId, applyState, practiceLessonId, pollMilliseconds]);

  useEffect(() => {
    if (!hasSnapshot || quantityEdited || currentPrice <= 0) return;
    const decimals = scenario.asset === "BTC" ? 4 : scenario.asset === "ETH" ? 3 : 2;
    const scale = 10 ** decimals;
    setQuantity(String(Math.max(0.01, Math.floor(Math.min(balance * 0.05 / currentPrice, live?.execution_terms?.liquidity_quantity ?? Infinity, 49980 / currentPrice) * scale) / scale)));
  }, [balance, currentPrice, hasSnapshot, quantityEdited, scenario.asset, live?.execution_terms?.liquidity_quantity]);

  async function act(url: string, values: Record<string, unknown>, closingId?: string) {
    if (mutation.current || !sessionId) return null;
    mutation.current = true;
    pollController.current?.abort();
    if (closingId) setClosingTradeIds([closingId]); else setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario_id: scenarioId, session_id: sessionId, lesson_id: practiceLessonId ?? null, entry_reason: entryReason, ...values })
      });
      if (response.status === 401) { window.location.replace("/login"); return null; }
        const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось выполнить действие.");
      applyState(data);
      return data as LiveState;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось выполнить действие.");
      return null;
    } finally {
      mutation.current = false;
      setPending(false);
      setClosingTradeIds([]);
    }
  }

  async function submitOrder(order: ScenarioOrder) {
    if (mutation.current) return;
    mutation.current = true;
    pollController.current?.abort();
    rememberOrder(order);
    setPending(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/trades", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(order), signal: AbortSignal.timeout(20000)
      });
      if (response.status === 401) { window.location.replace("/login"); return; }
      const data = await response.json();
      if (!response.ok) {
        if (isDefinitiveScenarioOrderRejection(response.status, data)) forgetOrder(order.request_id);
        throw new Error(data.error ?? "Не удалось выполнить действие.");
      }
      if (!isScenarioOrderReceipt(data, order.request_id)) throw new Error("Сервер не подтвердил запрос.");
      // A replay is a receipt, not a new order. Polling will refresh the current
      // market and wallet even if the original scenario or lesson has changed.
      if (!data.replayed && order.scenario_id === scenarioId && order.lesson_id === (practiceLessonId ?? null)) {
        const state = data as unknown as LiveState;
        applyState(state);
        if (state.trade) {
          setJournalPage(1);
          onFeedback(analyzeTrade(toMentorTrade(state.trade), visibleTrades.map(toMentorTrade).filter(trade => trade.id !== state.trade!.id), balance));
        }
      }
      forgetOrder(order.request_id);
      setNotice(data.replayed ? "Сделка уже сохранена. Повторного списания не было." : "Сделка сохранена, баланс обновлён.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Не удалось выполнить действие.");
    } finally {
      mutation.current = false;
      setPending(false);
    }
  }

  async function openTrade(side: TradeSide) {
    if (tradeDisabled || mutation.current || (side === "buy" ? buyStopError : sellStopError)) return;
    await submitOrder({ request_id: crypto.randomUUID(), scenario_id: scenarioId, session_id: sessionId,
      lesson_id: practiceLessonId ?? null, entry_reason: entryReason, side, quantity: parsedQuantity,
      stop_loss: parsedStop, expected_price: currentPrice });
  }

  async function closeTrade(trade: StoredTrade) {
    if (await act(`/api/trades/${trade.id}/close`, {}, trade.id)) setNotice("Позиция закрыта, результат зачислен на баланс.");
  }

  async function restartScenario() {
    if (!await act("/api/simulations/restart", {})) return;
    setStopLoss("");
    setQuantityEdited(false);
    setNotice("Начат новый случайный путь. Старые позиции закрыты, история сохранена.");
  }

  return (
    <div className="space-y-5">
    {practiceLessonId && <section className="panel rounded-lg p-5"><h2 className="text-lg">{t("Практика по уроку")}</h2><p className="mt-2 text-sm text-muted">{t("Критерий: запишите план, задайте стоп, риск не выше 3%, затем закройте позицию.")}</p><label className="mt-3 block text-sm">{t("План учебной сделки")}<textarea minLength={10} maxLength={1000} value={entryReason} onChange={event => setEntryReason(event.target.value)} className="mt-1 w-full rounded-md border border-ink/20 bg-white p-3" /></label>{live?.practice_completed && <p role="status" className="mt-2 text-steel">{t("Практика зачтена. Можно перейти к следующему уроку.")}</p>}<Link className="mt-3 inline-flex min-h-11 items-center text-accent underline" href="/obuchenie">{t("Вернуться к курсу")}</Link></section>}
    <section className="panel min-w-0 rounded-lg p-5">
      <div className="mb-5 flex flex-col justify-between gap-4 md:flex-row md:items-start">
        <div>
          <h2 className="text-xl font-bold">{t(scenario.title)}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">{t(scenario.description)} {t("Фокус урока:")} {t(scenario.lessonFocus)}</p>
        </div>
        <select
          aria-label={t("Сценарий")}
          className="h-10 rounded-md border border-ink/10 bg-white px-3 text-sm"
          disabled={pending || closingTradeIds.length > 0}
          onChange={(event) => {
            setLoading(true);
            setLive(null);
            setConnected(false);
            setStopLoss("");
            setQuantity("");
            setQuantityEdited(false);
            setScenarioId(event.target.value);
            setJournalPage(1);
            setError("");
            setNotice("");
          }}
          value={scenarioId}
        >
          {scenarios.filter(item => !item.requiredReward || rewards.some(reward => reward.day_number === item.requiredReward)).map((item) => <option key={item.id} value={item.id}>{t(item.title)} · {item.asset}</option>)}
        </select>
      </div>

      <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)]" data-testid="chart-and-mentor">
        <div className="relative min-w-0"><div className="lg:absolute lg:inset-0 lg:overflow-y-auto lg:rounded-lg"><MentorPanel feedback={feedback} /></div></div>
      <div className="grid min-w-0 items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_250px] xl:grid-cols-[minmax(0,1fr)_280px]" data-testid="market-workspace">
        {hasSnapshot ? <TradingChart key={scenarioId} candles={visibleCandles} asset={scenario.asset} price={currentPrice} openTrades={openTrades} rewardFrame={rewards.some(reward => reward.reward_type === "chart_frame")} /> : (
          <div className="grid h-[400px] place-items-center rounded-md bg-paper/50 p-3 text-sm text-muted lg:h-auto lg:min-h-[400px]" role="status">
            {loading ? <ContentPreview count={2} /> : t("Котировки недоступны")}
          </div>
        )}

        <div className="rounded-lg bg-paper/70 p-4">
          <div className="mb-4 grid grid-cols-2 gap-3">
            <Metric label={t("Баланс")} value={formatMoney(balance)} />
            <Metric label={`${t("Цена")} · USD`} value={hasSnapshot ? formatQuote(currentPrice, language) : "—"} />
          </div>
          <div className="mb-4 rounded-md bg-paper px-3 py-2 text-sm">
            <div className="flex items-center justify-between gap-2"><span className="text-muted">{t("Рыночное время")} (UTC)</span><span className="font-semibold">{hasSnapshot ? `${currentCandle.time} · ${candleIndex + 1}/${live.total_candles}` : "—"}</span></div>
            {hasSnapshot && <>
              <p className={`mt-2 text-xs font-semibold ${connected ? "text-[#08784f]" : "text-coral-deep"}`} role="status">
                {marketFinished ? t("Сеанс завершён") : `${connected ? live.paused ? t("● Пауза") : "● Live" : t("○ нет данных")} · ${connected ? t("обновлено") : t("последняя цена от")} ${new Date(live.snapshot_at).toLocaleTimeString("ru-RU", { timeZone: "UTC" })}`}
              </p>
              <div className="mt-2 flex gap-2">
                <button className="h-9 flex-1 rounded-md bg-accent px-3 text-xs font-semibold text-white disabled:opacity-50" disabled={pending || closingTradeIds.length > 0 || !connected || marketFinished} onClick={() => void act("/api/market/live", { action: live.paused ? "resume" : "pause" })} type="button">{live.paused ? t("Продолжить") : t("Пауза")}</button>
                <select aria-label={t("Длительность свечи")} className="h-9 rounded-md border border-ink/20 bg-white px-2 text-xs" disabled={pending || closingTradeIds.length > 0 || !connected || marketFinished} value={live.candle_ticks} onChange={(event) => void act("/api/market/live", { action: "speed", candle_ticks: Number(event.target.value) })}>
                  <option value={1}>{t("1 с")}</option><option value={3}>{t("3 с")}</option><option value={5}>{t("5 с")}</option><option value={15}>{t("15 с")}</option>
                </select>
              </div>
              <button className="mt-2 h-9 w-full rounded-md border border-ink/20 bg-white px-3 text-xs font-semibold disabled:opacity-50" disabled={pending || closingTradeIds.length > 0 || !connected} onClick={() => void restartScenario()} type="button">{t("Начать заново")}</button>
              <p className="mt-2 text-xs leading-5 text-muted">{t("Пауза и скорость общие для всех посетителей. Перезапуск закроет открытые позиции.")}</p>
            </>}
          </div>
          <label className="mb-3 block text-sm font-medium">{t("Размер позиции")}<input className="mt-1 h-10 w-full rounded-md border border-ink/10 px-3 disabled:bg-paper" aria-invalid={hasSnapshot && Boolean(quantityError || fundsError)} aria-describedby={hasSnapshot && (quantityError || fundsError) ? "quantity-error" : undefined} disabled={loading || pending || marketFinished} min="0.01" onChange={(event) => { setQuantityEdited(true); setQuantity(event.target.value); }} step={scenario.asset === "BTC" ? "0.0001" : scenario.asset === "ETH" ? "0.001" : "0.01"} type="number" value={quantity} />
          </label>
          {(stopValueError || (parsedStop !== null && buyStopError && sellStopError)) && <p id="stop-value-error" className="-mt-2 mb-3 text-xs text-coral-deep">{t(stopValueError ?? "Уровень стоп-лосса должен находиться по правильную сторону цены для выбранной сделки.")}</p>}
          {hasSnapshot && quantityError && <p id="quantity-error" className="-mt-2 mb-3 text-xs text-coral-deep">{t(quantityError)}</p>}
          {hasSnapshot && !quantityError && fundsError && <p id="quantity-error" className="-mt-2 mb-3 text-xs text-coral-deep">{t(fundsError)}</p>}
          <div className="mb-4">
            <label className="block text-sm font-medium">
              Stop-loss · USD
              <input className="mt-1 h-10 w-full rounded-md border border-ink/10 px-3 disabled:bg-paper" aria-invalid={Boolean(stopValueError)} aria-describedby={`stop-loss-examples${stopValueError ? " stop-value-error" : ""}`} disabled={loading || pending || marketFinished} onChange={(event) => setStopLoss(event.target.value)} placeholder={t("Уровень стоп-лосса")} type="number" value={stopLoss} />
            </label>
            <p id="stop-loss-examples" className="mt-1 text-xs leading-5 text-muted">{hasSnapshot ? stopExamples : ""}</p>
          </div>
          {chartScale.edgeStops.some(({ prices }) => prices.length > 1) && (
            <ul aria-label={t("Стопы за пределами графика")} className="mb-3 space-y-1 text-xs text-coral-deep">
              {chartScale.edgeStops.flatMap(({ direction, prices }) => prices.map((price) =>
                <li key={price}>{formatEdgeStop(direction, price, currentPrice, t("Стоп"), language)}</li>
              ))}
            </ul>
          )}
          <TradingTerms />
          <div className="grid grid-cols-2 gap-2">
            <TradeButton disabled={tradeDisabled || Boolean(buyStopError)} loading={pending} label="Buy" side="buy" onClick={() => void openTrade("buy")} />
            <TradeButton disabled={tradeDisabled || Boolean(sellStopError)} loading={pending} label="Sell" side="sell" onClick={() => void openTrade("sell")} />
          </div>
          {pendingOrder && <div role="status" className="mt-3 rounded-md border border-ink/15 bg-white p-3 text-sm">
            <p>{t("Результат предыдущего ордера неизвестен. Повторите тот же запрос.")}</p>
            <p className="mt-1 text-xs text-muted">{pendingOrder.side.toUpperCase()} · {pendingOrder.quantity} · {pendingOrder.scenario_id}</p>
            <button type="button" className="mt-2 min-h-11 w-full rounded-md bg-accent px-3 font-semibold text-white disabled:opacity-50" disabled={pending || closingTradeIds.length > 0} onClick={() => void submitOrder(pendingOrder)}>{t("Повторить")}</button>
          </div>}
          {hasSnapshot && !quantityError && <p className="mt-3 text-xs leading-5 text-muted">{t("Комиссия входа")}: ≈ {formatMoney(estimatedFee)} · {t("Спред")}: 0,04%. {t("Проскальзывание")}: 0–0,02%. {t("Лимит количества")}: {live?.execution_terms?.liquidity_quantity.toFixed(4) ?? "—"} {scenario.asset}.</p>}
          {hasSnapshot && !stopValueError && Boolean(buyStopError) !== Boolean(sellStopError) && (
            <p className="mt-2 text-xs text-muted">{t(sellStopError ? "Этот стоп подходит для Buy." : "Этот стоп подходит для Sell.")}</p>
          )}
          <p className="mt-2 text-xs leading-5 text-muted">{t("Случайный рынок · демонстрационные данные")}</p>
          {tradeReason && <p className="mt-1 text-xs text-muted">{t(tradeReason)}</p>}
          {(error || networkError) && <p aria-live="polite" className="mt-3 rounded-md bg-coral/10 px-3 py-2 text-sm text-coral-deep">{t(error || networkError)}</p>}
          {notice && <p aria-live="polite" className="mt-3 rounded-md bg-mint/20 px-3 py-2 text-sm">{t(notice)}</p>}
        </div>
      </div>

      </div>
    </section>
    <div className="min-w-0" data-testid="simulation-review">
      <section className="panel min-w-0 overflow-hidden rounded-lg" aria-label={t("Журнал сделок")}>
        <div className="flex items-center gap-2 border-b border-ink/10 px-4 py-3">
          <Activity className="text-steel" size={17} />
          <h3 className="font-semibold">{t("Журнал сделок")} · {scenario.asset}/USD</h3>
        </div>
        {loading ? <ContentPreview count={2} /> : visibleTrades.length === 0 ? (
          <div className="flex items-center gap-2 px-4 py-5 text-sm text-muted"><PlayCircle size={18} />{t("Сделок в этом сценарии пока нет.")}</div>
        ) : (
          <ul className="divide-y divide-ink/10" aria-label={t("Сделки")}>
            {pageTrades.map((trade) => <li className="space-y-2 px-4 py-3 text-sm" key={trade.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2"><span className="font-semibold">{trade.side.toUpperCase()} · {trade.asset_symbol}</span><span className="rounded bg-paper px-2 py-1 text-xs text-muted">{t(trade.status === "open" ? "Открыта" : trade.status === "closed" ? "Закрыта" : "Отменена")}</span></div>
                <span className="font-semibold tabular-nums" aria-label={t("Результат")}>{trade.realized_pnl === null ? "—" : formatSignedMoney(Number(trade.realized_pnl))}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums"><span><span className="text-muted">{t("Вход")}: </span>{formatUsd(Number(trade.entry_price), language)}</span>{trade.exit_price !== null && <span><span className="text-muted">{t("Выход")}: </span>{formatUsd(Number(trade.exit_price), language)}</span>}</div>
              <dl className="grid grid-cols-3 gap-2 text-xs">
                <div className="min-w-0"><dt className="text-muted">{t("Кол-во")}</dt><dd className="break-words font-medium tabular-nums">{Number(trade.quantity)}</dd></div>
                <div className="min-w-0"><dt className="text-muted">{t("Стоп")}</dt><dd className="break-words font-medium tabular-nums">{trade.stop_loss === null ? t("нет") : formatUsd(Number(trade.stop_loss), language)}</dd></div>
                <div className="min-w-0"><dt className="text-muted">{t("Риск")}</dt><dd className="font-medium tabular-nums">{formatPercent(Number(trade.risk_percent))}</dd></div>
              </dl>
              {notes && <Suspense fallback={null}><PositionNotes notes={notes} tradeId={trade.id} /></Suspense>}
              {trade.status === "open" && trade.session_id === sessionId && connected && (() => {
                const marked = markedPositionPnl(trade, currentPrice);
                return marked === null ? null : <p className="text-xs text-muted">{t("Оценочный результат без расходов выхода")}: {formatSignedMoney(marked)}</p>;
              })()}
              <TradeCosts trade={trade} />
              {trade.status === "open" && <div className="flex justify-end"><button className="min-h-11 rounded-md border border-ink/15 bg-paper px-3 text-xs font-semibold disabled:opacity-60" disabled={pending || closingTradeIds.includes(trade.id)} onClick={() => void closeTrade(trade)} type="button">{closingTradeIds.includes(trade.id) ? t("Обработка…") : t("Закрыть")}</button></div>}
            </li>)}
          </ul>
        )}
        {!loading && visibleTrades.length > 0 && <nav aria-label={t("Навигация по журналу")} className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 px-4 py-3 text-sm">
          <span aria-live="polite">{t("Страница")} {currentPage} {t("из")} {pageCount} · {pageStart + 1}–{Math.min(pageStart + JOURNAL_PAGE_SIZE, visibleTrades.length)} / {visibleTrades.length}</span>
          <div className="flex gap-2">
            <button type="button" className="rounded-md border border-ink/15 px-3 py-2 disabled:opacity-40" disabled={currentPage === 1} onClick={() => setJournalPage(currentPage - 1)}>{t("Назад")}</button>
            <button type="button" className="rounded-md border border-ink/15 px-3 py-2 disabled:opacity-40" disabled={currentPage === pageCount} onClick={() => setJournalPage(currentPage + 1)}>{t("Далее")}</button>
          </div>
        </nav>}
      </section>
    </div>
    </div>
  );
}

function TradeCosts({ trade }: { trade: StoredTrade }) {
  const { t, formatMoney, formatSignedMoney } = useLanguage();
  const { rate } = usePreferences();
  const { fees, gross, fills } = executionCosts(trade, rate ?? 1);
  if (!fees && !fills?.spread && !fills?.slippage) return null;
  return <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-muted">
    {gross !== null && <span>{t("До издержек")}: {formatSignedMoney(gross)}</span>}
    <span>{t("Комиссия")}: {formatMoney(fees)}</span>
    {fills && <>
      <span>{t("Спред")}: {formatMoney(fills.spread)}</span>
      <span>{t("Проскальзывание")}: {formatMoney(fills.slippage)}</span>
      {fills.adjustment !== 0 && <span>{t("Округление")}: {formatSignedMoney(fills.adjustment)}</span>}
    </>}
  </div>;
}

function formatQuote(value: number, language: Language = "ru") {
  return value.toLocaleString(localeOf(language), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatEdgeStop(direction: "↓" | "↑", price: number, currentPrice: number, label: string, language: Language) {
  const distance = ((price - currentPrice) / currentPrice * 100).toLocaleString(localeOf(language), {
    signDisplay: "exceptZero", minimumFractionDigits: 1, maximumFractionDigits: 1
  }).replace("-", "−");
  return `${direction} ${label} ${formatQuote(price, language)} (${distance} %)`;
}

function toMentorTrade(trade: StoredTrade): Trade {
  return {
    id: trade.id,
    side: trade.side,
    asset: trade.asset_symbol,
    entryPrice: Number(trade.entry_price),
    quantity: Number(trade.quantity),
    stopLoss: trade.stop_loss === null ? undefined : Number(trade.stop_loss),
    riskPercent: Number(trade.risk_percent),
    createdAt: trade.created_at
  };
}

function TradeButton({ disabled, loading, label, side, onClick }: { disabled: boolean; loading: boolean; label: string; side: TradeSide; onClick: () => void }) {
  const { t } = useLanguage();
  const isBuy = side === "buy";
  return (
    <button
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-md px-3 text-sm font-bold transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-55 ${isBuy ? "bg-mint text-ink" : "bg-coral-deep text-white"}`}
      disabled={disabled}
      onClick={onClick}
      type="button"
    >
      {loading ? <LoaderCircle className="animate-spin" size={16} /> : isBuy ? <ArrowUp size={17} /> : <ArrowDown size={17} />}
      {loading ? t("Подождите") : label}
    </button>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  const { t } = useLanguage();
  return <div className="rounded-md bg-white px-3 py-2 shadow-sm"><p className="text-xs text-muted">{t(label)}</p><p className="font-bold">{value}</p></div>;
}

function PositionNotes({ notes, tradeId }: { notes: NonNullable<SimulatorProps["notes"]>; tradeId: string }) {
  const { t } = useLanguage();
  return use(notes).filter(n => n.trade_id === tradeId).map((n, i) =>
    <p key={i} className="rounded bg-paper p-2 text-sm"><strong>{t("Заметка преподавателя")}</strong> · {n.note}</p>);
}
