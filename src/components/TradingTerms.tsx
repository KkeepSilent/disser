"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { pick } from "@/lib/translations";

export function TradingTerms() {
  const { language } = useLanguage();
  const [active, setActive] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null), id = useId();
  const terms = pick({ ru: [
    ["Стоп-лосс", "Уровень защитного выхода: ниже входа для Buy, выше для Sell. Исполнение может отличаться от уровня стопа из-за движения цены и издержек."],
    ["Лонг", "Позиция Buy: рост цены приносит прибыль до издержек, падение — убыток. Чтобы выйти, закройте позицию в журнале."],
    ["Шорт", "Позиция Sell: падение цены приносит прибыль до издержек, рост — убыток. Sell открывает отдельный шорт, а не закрывает Buy."],
    ["Маржа", "При открытии учебного шорта резервируются выручка от продажи и такая же сумма собственных USD. Резерв освобождается при закрытии позиции после расчёта по цене выхода."]
  ], kk: [
    ["Стоп-лосс", "Қорғаныш шығу деңгейі: Buy үшін кіруден төмен, Sell үшін жоғары. Баға қозғалысы мен шығындарға байланысты орындалу стоп деңгейінен өзгеше болуы мүмкін."],
    ["Лонг", "Buy позициясы: бағаның өсуі шығындарға дейін пайда әкеледі, төмендеуі — шығын. Шығу үшін позицияны журналда жабыңыз."],
    ["Шорт", "Sell позициясы: бағаның төмендеуі шығындарға дейін пайда әкеледі, өсуі — шығын. Sell Buy-ды жаппайды, бөлек шорт ашады."],
    ["Маржа", "Оқу шортын ашқанда сатудан түскен түсім және сонша өз USD қаражатыңыз резервке қойылады. Позиция жабылып, шығу бағасы бойынша есеп айырысқанда резерв босатылады."]
  ], en: [
    ["Stop-loss", "A protective exit level: below entry for Buy, above entry for Sell. Execution may differ from the stop level due to price changes and costs."],
    ["Long", "A Buy position: a rising price creates a profit before costs; a falling price creates a loss. Exit by closing the position in the journal."],
    ["Short", "A Sell position: a falling price creates a profit before costs; a rising price creates a loss. Sell opens a separate short rather than closing a Buy."],
    ["Margin", "Opening a practice short reserves the sale proceeds and an equal amount of your own USD. Closing the position settles the purchase at the exit price and releases the reserve."]
  ] }, language);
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
