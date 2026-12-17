"use client";

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CandlestickChart, ChevronLeft, ChevronRight, Minus, Plus, RotateCcw } from "lucide-react";
import { Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLanguage } from "@/components/LanguageProvider";
import type { Candle } from "@/lib/types";
import { getChartScale, type ChartTrade } from "@/lib/chart";
import { candleViewport, panCandleViewport, zoomCandleViewport, shiftPriceDomain, initialChartViewport, MIN_CANDLE_SPACING, MAX_CANDLE_SPACING, CHART_LEFT_MARGIN } from "@/lib/chart-viewport";

type ChartProps = {
  rewardFrame?: boolean;
  candles: Candle[]; asset: string; price: number;
  openTrades: (ChartTrade & { id: string; side: string })[];
};
type ChartRow = { slot: number; candle?: Candle; range?: [number, number]; volume?: number; ma7?: number; ma25?: number; ma99?: number };
const UP = "var(--chart-up)", DOWN = "var(--chart-down)", GRID = "var(--chart-grid)", MUTED = "var(--chart-muted)";
const AVERAGES = [{ period: 7, key: "ma7", color: "var(--chart-ma-fast)" }, { period: 25, key: "ma25", color: "var(--chart-ma-mid)" }, { period: 99, key: "ma99", color: "var(--chart-ma-slow)" }] as const;
type DragState = { pointerId: number; x: number; y: number; referenceTime: string; endOffset: number; step: number; priceDomain: [number, number] | null; priceHeight: number };

export function TradingChart({ candles, asset, price, openTrades, rewardFrame = false }: ChartProps) {
  const { t, language } = useLanguage();
  const root = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const [width, setWidth] = useState(640);
  const [viewport, setViewport] = useState(initialChartViewport);
  const [dragging, setDragging] = useState(false);
  const [averages, setAverages] = useState(true);
  const [hoveredTime, setHoveredTime] = useState<string | null>(null);
  const syncId = useId();
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const range = candleViewport(candles, width, viewport);
  const start = Math.max(0, Math.ceil(range.from));
  const end = Math.min(candles.length, Math.floor(range.to) + 1);
  const shown = candles.slice(start, end);
  const rows = useMemo(() => {
    return candles.map((candle, index) => {
      const row: ChartRow = { slot: index, candle, range: [candle.low, candle.high], volume: candle.volume };
      for (const { period, key } of AVERAGES) {
        if (index >= period - 1) row[key] = candles.slice(index - period + 1, index + 1).reduce((sum, item) => sum + item.close, 0) / period;
      }
      return row;
    });
  }, [candles]);
  const averagePrices = averages ? rows.slice(start, end).flatMap(row => [row.ma7, row.ma25, row.ma99].filter((value): value is number => value !== undefined)) : [];
  const scale = getChartScale(shown, range.following ? price : shown.at(-1)?.close ?? price, openTrades, averagePrices, viewport.priceDomain ?? undefined);
  const hovered = rows.find(row => row.candle?.time === hoveredTime);
  const legendRow = hovered ?? rows.find(row => row.candle?.time === shown.at(-1)?.time);
  const candle = legendRow?.candle ?? candles.at(-1);
  const direction = candle && candle.close < candle.open ? DOWN : UP;
  const lastDirection = candles.at(-1) && candles.at(-1)!.close < candles.at(-1)!.open ? DOWN : UP;
  const maxVolume = Math.max(1, ...shown.map(item => item.volume));
  const volumeUnit = 10 ** Math.floor(Math.log10(maxVolume));
  const volumeCeiling = Math.ceil(maxVolume * 1.1 / volumeUnit) * volumeUnit;
  const timeSlots = rows.slice(start, end).map(row => row.slot);
  const timeTicks = timeSlots.filter((_, index) => index % Math.max(1, Math.ceil(timeSlots.length / Math.max(2, Math.floor(width / 130)))) === 0);
  const number = (value: number, digits = 2) => value.toLocaleString(language === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: digits });
  const quote = (value: number) => value.toLocaleString(language === "en" ? "en-US" : "ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const compact = (value: number) => new Intl.NumberFormat(language === "en" ? "en-US" : "ru-RU", { notation: "compact", maximumFractionDigits: 1 }).format(value);
  const hover = (state: { chartX?: number } | null) => {
    if (drag.current) return;
    const x = state?.chartX;
    if (x === undefined || x < CHART_LEFT_MARGIN || x > CHART_LEFT_MARGIN + range.plotWidth) { setHoveredTime(null); return; }
    const index = Math.round(range.from + (x - CHART_LEFT_MARGIN) / range.step);
    setHoveredTime(rows[index]?.candle?.time ?? null);
  };
  const move = (offset: number) => {
    setViewport(current => panCandleViewport(candles, width, current, candleViewport(candles, width, current).to + offset));
    setHoveredTime(null);
  };
  const zoom = (amount: number) => {
    setViewport(current => zoomCandleViewport(candles, width, current, current.spacing + amount));
    setHoveredTime(null);
  };
  const reset = () => { setViewport(initialChartViewport()); setHoveredTime(null); };

  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (drag.current || (event.deltaX === 0 && event.deltaY === 0)) return;
      event.preventDefault();
      const pixels = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      const x = event.clientX - element.getBoundingClientRect().left - CHART_LEFT_MARGIN;
      setViewport(current => {
        const view = candleViewport(candles, width, current);
        if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
          return panCandleViewport(candles, width, current, view.to + (event.shiftKey ? event.deltaY : event.deltaX) * pixels / view.step);
        }
        const delta = Math.max(-150, Math.min(150, event.deltaY * pixels));
        return zoomCandleViewport(candles, width, current, current.spacing * Math.exp(-delta * 0.002), x / view.plotWidth);
      });
      setHoveredTime(null);
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [candles, width]);

  const beginDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || !candles.length) return;
    const pricePane = (event.target as Element).closest('[data-testid="price-pane"]');
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, referenceTime: candles.at(-1)!.time,
      endOffset: range.to - (candles.length - 1), step: range.step,
      priceDomain: pricePane ? [...scale.domain] : null, priceHeight: Math.max(1, (pricePane?.clientHeight ?? 0) - 8) };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (event.pointerType === "mouse") event.preventDefault();
    setDragging(true); setHoveredTime(null);
  };
  const pan = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = drag.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
    const reference = Math.max(0, candles.findIndex(candle => candle.time === gesture.referenceTime));
    setViewport(current => {
      const next = panCandleViewport(candles, width, current, reference + gesture.endOffset - dx / gesture.step);
      return gesture.priceDomain && Math.abs(dy) > 4 ? { ...next, priceDomain: shiftPriceDomain(gesture.priceDomain, dy, gesture.priceHeight) } : next;
    });
  };
  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null; setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left - CHART_LEFT_MARGIN;
    const inside = event.type === "pointerup" && x >= 0 && x <= range.plotWidth && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    setHoveredTime(inside ? rows[Math.round(range.from + x / range.step)]?.candle?.time ?? null : null);
  };

  return <div ref={root} tabIndex={0} aria-describedby={`${syncId}-help`} onKeyDown={event => {
    if (event.target !== event.currentTarget) return;
    const actions: Record<string, () => void> = { ArrowLeft: () => move(-5), ArrowRight: () => move(5), "+": () => zoom(4), "=": () => zoom(4), "-": () => zoom(-4), Home: reset };
    if (actions[event.key]) { event.preventDefault(); actions[event.key](); }
  }} className={`relative h-[400px] min-w-0 overflow-hidden rounded-md bg-white text-ink shadow-sm lg:h-auto lg:min-h-[400px] ${rewardFrame ? "ring-2 ring-accent/40" : ""}`} role="group" aria-label={`${t("Свечной график")} ${asset}. ${t("Цена")}: ${quote(price)}`} data-testid="trading-chart" data-reward-frame={rewardFrame} data-visible-from={range.from} data-visible-to={range.to} data-candle-spacing={range.step} data-follow-live={range.following}>
    <p id={`${syncId}-help`} className="sr-only">{t("Стрелки перемещают график, плюс и минус меняют масштаб, Home возвращает к текущей цене.")} {candle && `${t("Открытие")}: ${quote(candle.open)}. ${t("Максимум")}: ${quote(candle.high)}. ${t("Минимум")}: ${quote(candle.low)}. ${t("Закрытие")}: ${quote(candle.close)}.`}</p>
    <div className="absolute inset-0 flex flex-col">
      <div className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-olive/10 px-3 py-1 text-xs">
        <div className="flex min-w-0 items-center gap-2 font-semibold"><CandlestickChart size={15} className="text-accent" aria-hidden="true" /><span>{asset}/USD</span><span className="hidden font-normal text-steel sm:inline">UTC</span></div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" aria-pressed={averages} title={t("Скользящие средние")} aria-label={t("Скользящие средние")} onClick={() => setAverages(value => !value)} className={`h-8 rounded px-2 font-semibold hover:bg-paper ${averages ? "text-accent" : "text-steel"}`}>MA</button>
          <ChartButton label={t("Предыдущие свечи")} disabled={range.to <= range.earliest + 0.0001} onClick={() => move(-Math.max(1, Math.floor(range.span / 2)))}><ChevronLeft size={15} /></ChartButton>
          <ChartButton label={t("Следующие свечи")} disabled={range.following} onClick={() => move(Math.max(1, Math.floor(range.span / 2)))}><ChevronRight size={15} /></ChartButton>
          <ChartButton label={t("Уменьшить график")} disabled={viewport.spacing <= MIN_CANDLE_SPACING || range.span >= 124} onClick={() => zoom(-4)}><Minus size={15} /></ChartButton>
          <ChartButton label={t("Увеличить график")} disabled={viewport.spacing >= MAX_CANDLE_SPACING || range.span <= 6} onClick={() => zoom(4)}><Plus size={15} /></ChartButton>
          <ChartButton label={t("К текущей цене")} onClick={reset}><RotateCcw size={14} /></ChartButton>
        </div>
      </div>
      <div className="flex min-h-8 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1 text-[10px] leading-4 sm:text-[11px]" aria-live="off">
        <span className="text-steel">{candle?.time ?? "—"}</span>
        {candle && <>
          {[["ОТКР", candle.open], ["МАКС", candle.high], ["МИН", candle.low], ["ЗАКР", candle.close]].map(([label, value]) => <span key={label}><span className="mr-1 text-steel">{t(String(label))}</span><span style={{ color: direction }}>{number(Number(value))}</span></span>)}
          <span style={{ color: direction }}>{candle.close >= candle.open ? "+" : "−"}{number(Math.abs(candle.close - candle.open))} ({candle.close >= candle.open ? "+" : "−"}{number(Math.abs((candle.close - candle.open) / candle.open * 100))}%)</span>
        </>}
      </div>
      {averages && <div className="flex h-6 shrink-0 items-center gap-3 px-3 text-[10px]">{AVERAGES.map(({ period, key, color }) => <span key={key} style={{ color }}>MA({period}) <span className="tabular-nums">{legendRow?.[key] === undefined ? "—" : number(legendRow[key]!)}</span></span>)}</div>}
      <div ref={plot} className={`grid min-h-0 flex-1 touch-pan-y select-none grid-rows-[minmax(0,1fr)_96px] sm:grid-rows-[minmax(0,1fr)_120px] ${dragging ? "cursor-grabbing" : "cursor-grab"}`} onPointerDown={beginDrag} onPointerMove={pan} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag} onDoubleClick={event => { event.preventDefault(); reset(); }} data-testid="chart-gestures">
        <div className="min-h-0" data-testid="price-pane">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} syncId={syncId} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barCategoryGap="10%" onMouseMove={hover} onMouseLeave={() => setHoveredTime(null)}>
              <CartesianGrid stroke={GRID} strokeWidth={0.75} />
              <XAxis xAxisId="time" type="number" dataKey="slot" domain={[range.from, range.to]} allowDataOverflow ticks={timeTicks} hide />
              <YAxis yAxisId="price" orientation="right" domain={scale.domain} allowDataOverflow ticks={scale.ticks} tickFormatter={value => number(value, scale.decimals)} tick={{ fontSize: 10, fill: MUTED }} tickLine={false} axisLine={{ stroke: "var(--chart-label-bg)" }} width={86} />
              <Tooltip cursor={false} content={() => null} />
              <Bar yAxisId="price" xAxisId="time" dataKey="range" barSize={range.step * 0.9} shape={<CandleShape />} isAnimationActive={false} />
              {averages && AVERAGES.map(({ key, color }) => <Line key={key} xAxisId="time" yAxisId="price" dataKey={key} stroke={color} strokeWidth={1} dot={false} activeDot={false} isAnimationActive={false} type="linear" />)}
              <ReferenceLine xAxisId="time" yAxisId="price" y={price} stroke={lastDirection} strokeOpacity={0.7} strokeDasharray="3 3" label={props => <PriceLabel {...props} price={quote(price)} time={candles.at(-1)?.time ?? ""} color={lastDirection} />} />
              {openTrades.map(trade => <ReferenceLine key={trade.id} xAxisId="time" yAxisId="price" y={Number(trade.entry_price)} stroke="var(--chart-ma-slow)" strokeDasharray="4 4" label={{ value: `${t("Вход")} ${trade.side.toUpperCase()}`, position: "insideTopLeft", fill: "var(--chart-ma-slow)", fontSize: 10 }} />)}
              {scale.insideStops.map(stop => <ReferenceLine key={stop} xAxisId="time" yAxisId="price" y={stop} stroke={DOWN} strokeDasharray="4 4" label={{ value: `${t("Стоп")} ${quote(stop)}`, position: "insideTopLeft", fill: "var(--chart-down)", fontSize: 10 }} />)}
              {scale.edgeStops.map(({ direction: arrow, boundary, prices }) => <ReferenceLine key={arrow} xAxisId="time" yAxisId="price" y={boundary} stroke={DOWN} strokeDasharray="4 4" label={{ value: `${arrow} ${t("Стоп")} ${quote(prices[0])} (${number((prices[0] - price) / price * 100, 1)}%)${prices.length > 1 ? ` · +${prices.length - 1}` : ""}`, position: arrow === "↓" ? "insideTopLeft" : "insideBottomLeft", fill: "var(--chart-down)", fontSize: 10 }} />)}
              {hovered?.candle && <ReferenceLine xAxisId="time" yAxisId="price" x={hovered.slot} stroke="var(--chart-muted)" strokeDasharray="3 3" />}
              {hovered?.candle && <ReferenceLine xAxisId="time" yAxisId="price" y={hovered.candle.close} stroke="var(--chart-muted)" strokeDasharray="3 3" />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <div className="relative min-h-0 border-t border-olive/10" data-testid="volume-pane">
          <div className="pointer-events-none absolute left-3 top-1 z-10 text-[10px] text-steel">{t("Объём")} ({asset}) <span className="ml-1 text-ink">{compact(candle?.volume ?? 0)}</span></div>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={rows} syncId={syncId} margin={{ top: 22, right: 8, bottom: 4, left: 8 }} barCategoryGap="10%" onMouseMove={hover} onMouseLeave={() => setHoveredTime(null)}>
              <CartesianGrid stroke={GRID} strokeWidth={0.75} />
              <XAxis xAxisId="time" type="number" dataKey="slot" domain={[range.from, range.to]} allowDataOverflow ticks={timeTicks} tickFormatter={slot => rows[Number(slot)]?.candle?.time ?? ""} axisLine={{ stroke: "var(--chart-label-bg)" }} tickLine={false} tick={{ fontSize: 10, fill: MUTED }} height={24} minTickGap={45} />
              <YAxis yAxisId="volume" orientation="right" domain={[0, volumeCeiling]} ticks={[0, volumeCeiling / 2, volumeCeiling]} tickFormatter={compact} tick={{ fontSize: 10, fill: MUTED }} tickLine={false} axisLine={{ stroke: "var(--chart-label-bg)" }} width={86} />
              <Tooltip cursor={false} content={() => null} />
              <Bar xAxisId="time" yAxisId="volume" dataKey="volume" barSize={range.step * 0.9} shape={<VolumeShape />} isAnimationActive={false} />
              {hovered?.candle && <ReferenceLine xAxisId="time" yAxisId="volume" x={hovered.slot} stroke="var(--chart-muted)" strokeDasharray="3 3" label={props => <TimeLabel {...props} time={hovered.candle!.time} chartWidth={width} />} />}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  </div>;
}

function ChartButton({ label, children, disabled, onClick }: { label: string; children: React.ReactNode; disabled?: boolean; onClick: () => void }) {
  return <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="inline-flex h-8 w-7 items-center justify-center rounded text-steel hover:bg-paper hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-30">{children}</button>;
}
type ShapeProps = { x?: number; y?: number; width?: number; height?: number; payload?: ChartRow };
function CandleShape({ x = 0, y = 0, width = 0, height = 0, payload }: ShapeProps) {
  if (!payload?.candle) return null;
  const { open, high, low, close } = payload.candle;
  const toPx = (value: number) => high === low ? y : y + (high - value) / (high - low) * height;
  const color = close >= open ? UP : DOWN;
  const center = Math.round(x + width / 2) + 0.5;
  const bodyWidth = Math.max(1, Math.floor(width * 0.86));
  return <g className="candle-shape" data-direction={close >= open ? "up" : "down"} data-time={payload.candle.time}>
    <line x1={center} x2={center} y1={toPx(high)} y2={toPx(low)} stroke={color} strokeWidth={1} />
    <rect x={center - bodyWidth / 2} y={toPx(Math.max(open, close))} width={bodyWidth} height={Math.max(1, Math.abs(toPx(open) - toPx(close)))} fill={color} />
  </g>;
}
function VolumeShape({ x = 0, y = 0, width = 0, height = 0, payload }: ShapeProps) {
  if (!payload?.candle) return null;
  const bodyWidth = Math.max(1, Math.floor(width * 0.86));
  return <rect className="volume-bar" data-time={payload.candle.time} x={Math.round(x + width / 2) + 0.5 - bodyWidth / 2} y={y} width={bodyWidth} height={Math.max(1, height)} fill={payload.candle.close >= payload.candle.open ? UP : DOWN} fillOpacity={0.8} />;
}
function PriceLabel({ viewBox, price, time, color }: { viewBox?: { x?: number; y?: number; width?: number }; price: string; time: string; color: string }) {
  if (viewBox?.x === undefined || viewBox.y === undefined || viewBox.width === undefined) return null;
  return <g className="current-price-label" pointerEvents="none" transform={`translate(${viewBox.x + viewBox.width + 2},${viewBox.y - 17})`}>
    <rect width={80} height={34} rx={2} fill="var(--chart-label-bg)" />
    <text x={5} y={13} fill={color} fontSize={10} fontWeight={600}>{price}</text><text x={5} y={26} fill="var(--chart-muted)" fontSize={9}>{time}</text>
  </g>;
}

function TimeLabel({ viewBox, time, chartWidth }: { viewBox?: { x?: number; y?: number; height?: number }; time: string; chartWidth: number }) {
  if (viewBox?.x === undefined || viewBox.y === undefined || viewBox.height === undefined) return null;
  const x = Math.max(8, Math.min(chartWidth - 166, viewBox.x - 35));
  return <g className="crosshair-time-label" pointerEvents="none" transform={`translate(${x},${viewBox.y + viewBox.height + 3})`}>
    <rect width={70} height={20} rx={2} fill="var(--chart-muted)" /><text x={35} y={14} textAnchor="middle" fill="#ffffff" fontSize={10}>{time}</text>
  </g>;
}
