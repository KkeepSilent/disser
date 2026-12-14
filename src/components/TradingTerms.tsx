"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";

export function TradingTerms() {
  const { language } = useLanguage();
  const [active, setActive] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null), id = useId();
  const terms = language === "ru" ? [
    ["Стоп-лосс", "Уровень защитного выхода: ниже входа для Buy, выше для Sell. Исполнение может отличаться от уровня стопа из-за движения цены и издержек."],
    ["Лонг", "Позиция Buy: рост цены приносит прибыль до издержек, падение — убыток. Чтобы выйти, закройте позицию в журнале."],
    ["Шорт", "Позиция Sell: падение цены приносит прибыль до издержек, рост — убыток. Sell открывает отдельный шорт, а не закрывает Buy."],
    ["Маржа", "На бирже это обеспечение заёмной позиции. Здесь плеча и ликвидации нет: сервер ограничивает номинал сделки доступным капиталом. Денежный баланс и стоимость всех позиций — разные величины."]
  ] : [
    ["Stop-loss", "A protective exit level: below entry for Buy, above entry for Sell. Execution may differ from the stop level due to price changes and costs."],
    ["Long", "A Buy position: a rising price creates a profit before costs; a falling price creates a loss. Exit by closing the position in the journal."],
    ["Short", "A Sell position: a falling price creates a profit before costs; a rising price creates a loss. Sell opens a separate short rather than closing a Buy."],
    ["Margin", "On an exchange, collateral for a leveraged position. This simulator has no leverage or liquidation: the server limits trade notional to available capital. Cash balance and the value of all positions are different measures."]
  ];
  useEffect(() => {
    const outside = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setActive(null); };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, []);
  return <div ref={root} className="relative mb-3" onKeyDown={event => { if (event.key === "Escape") setActive(null); }}>
    <div className="flex flex-wrap gap-x-3 gap-y-1">{terms.map(([name], index) => <button key={index} type="button" aria-expanded={active === index} aria-controls={`${id}-definition`} aria-describedby={active === index ? `${id}-definition` : undefined} onClick={() => setActive(active === index ? null : index)} className="min-h-11 text-xs text-steel underline decoration-dotted underline-offset-4">{name} ?</button>)}</div>
    {active !== null && <p id={`${id}-definition`} role="note" className="absolute left-0 right-0 top-full z-30 rounded-md border border-ink/15 bg-white p-3 text-sm leading-6 shadow-md"><strong>{terms[active][0]}: </strong>{terms[active][1]}</p>}
  </div>;
}
