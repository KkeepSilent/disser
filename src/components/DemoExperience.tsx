"use client";
import { pick } from "@/lib/translations";
import Link from "next/link";
import { useEffect, useState } from "react";
import { TradingChart } from "@/components/TradingChart";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";
import { shuffle, type CourseLesson } from "@/lib/learning";
import type { Candle } from "@/lib/types";

const first: Candle = { time: "00:00:00", open: 67000, high: 67000, low: 67000, close: 67000, volume: 1 };
export function DemoExperience({ lesson, answerId }: { lesson: CourseLesson; answerId: string }) {
  const { language, t, formatMoney } = useLanguage();
  const [candles, setCandles] = useState<Candle[]>([first]);
  const [answer, setAnswer] = useState(""), [checked, setChecked] = useState(false), [entry, setEntry] = useState<number | null>(null), [result, setResult] = useState<number | null>(null);
  const [options, setOptions] = useState(lesson.quiz[0].options);
  useEffect(() => setOptions(shuffle(lesson.quiz[0].options)), [lesson]);
  useEffect(() => {
    let tick = 0;
    const timer = setInterval(() => { tick++; setCandles(current => {
      const open = current.at(-1)!.close, close = Math.round(open * (1 + (Math.random() - .5) * .001) * 100) / 100;
      return [...current, { time: `00:${String(Math.floor(tick / 60) % 60).padStart(2, "0")}:${String(tick % 60).padStart(2, "0")}`, open, close, high: Math.max(open, close) + 2, low: Math.min(open, close) - 2, volume: 1 + Math.random() * 3 }].slice(-60);
    }); }, 1000);
    return () => clearInterval(timer);
  }, []);
  const price = candles.at(-1)!.close, material = pick(lesson.content, language), question = lesson.quiz[0];
  const passed = checked && answer === answerId;
  return <main className="mx-auto min-h-screen max-w-5xl space-y-5 px-4 py-6"><header className="panel flex flex-wrap items-center justify-between gap-4 rounded-lg p-5"><h1 className="text-2xl">MarketLab · {t("Демо")}</h1><div className="flex items-center gap-4"><LanguageToggle /><Link className="text-accent underline" href="/login">{t("Войти")}</Link></div></header><p className="text-muted">{t("Один урок, один вопрос и одна тренировочная позиция без регистрации. Данные и деньги виртуальные.")}</p><article className="notebook-sheet notebook-lesson rounded-lg"><h2 className="text-2xl">{material.title}</h2><p className="my-4 font-medium">{material.goal}</p>{material.sections.map((section, i) => <section key={i} className="mb-4"><h3 className="mb-2 text-lg">{section.title}</h3>{section.paragraphs.map((text, j) => <p key={j} className="mb-2 leading-7 text-muted">{text}</p>)}</section>)}</article><section className="panel rounded-lg p-5"><h2 className="mb-4 text-xl">{t("Проверьте себя")}</h2><fieldset><legend className="mb-3">{pick(question.prompt, language)}</legend><div className="grid gap-3 sm:grid-cols-2">{options.map(option => <label key={option.id} className="flex gap-2 rounded-md bg-paper p-3"><input type="radio" name="demo-answer" checked={answer === option.id} onChange={() => { setAnswer(option.id); setChecked(false); }} />{pick(option.text, language)}</label>)}</div></fieldset><button disabled={!answer} onClick={() => setChecked(true)} className="my-4 min-h-11 rounded-md bg-accent px-4 text-white disabled:opacity-50">{t("Проверить ответы")}</button>{checked && <p role="status">{t(passed ? "Верно. Теперь попробуйте учебную сделку." : "Неверно. Перечитайте раздел и попробуйте ещё раз.")}</p>}</section><section className="panel rounded-lg p-5"><h2 className="mb-4 text-xl">{t("Одна тренировочная сделка")}</h2><p className="mb-4 text-sm text-muted">{t("Изолированный случайный рынок BTC: цена меняется раз в секунду. Ничего не отправляется в ваш торговый аккаунт.")}</p><TradingChart candles={candles} asset="BTC" price={price} openTrades={[]} /><p className="mt-4">{t("Цена")}: {formatMoney(price)} · {t("Кол-во")}: 0.01 BTC</p>{result === null ? <div className="mt-3 flex flex-wrap gap-3"><button disabled={!passed || entry !== null} onClick={() => setEntry(price)} className="min-h-11 rounded-md bg-accent px-4 text-white disabled:opacity-50">{t("Открыть учебный Buy")}</button><button disabled={entry === null} onClick={() => setResult((price - entry!) * .01)} className="min-h-11 rounded-md border border-ink/20 px-4 disabled:opacity-50">{t("Закрыть")}</button></div> : <p role="status" className="mt-4">{t("Учебный результат")}: {formatMoney(result)}. {t("Демо завершено. Продолжите обучение после входа.")}</p>}{entry !== null && result === null && <p className="mt-3">{t("Вход")}: {formatMoney(entry)}</p>}<Link className="mt-5 inline-flex min-h-11 items-center text-accent underline" href="/login">{t("Полный курс: войти как edu / 123")}</Link></section></main>;
}
