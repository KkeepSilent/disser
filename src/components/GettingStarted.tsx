"use client";
import { pick } from "@/lib/translations";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";

export function GettingStarted({ userId }: { userId: string }) {
  const { language, t } = useLanguage();
  const [visible, setVisible] = useState(false);
  const key = `trademind-introduction:${userId}`;
  useEffect(() => { try { setVisible(localStorage.getItem(key) !== "done"); } catch { setVisible(true); } }, [key]);
  if (!visible) return null;
  return <aside aria-label={t("С чего начать")} className="panel mb-5 rounded-lg p-4">
    <div className="flex items-center justify-between gap-3"><h2 className="text-xl">{t("С чего начать")}</h2><button className="min-h-11 px-3 text-sm text-steel underline" type="button" onClick={() => { setVisible(false); try { localStorage.setItem(key, "done"); } catch {} }}>{t("Понятно")}</button></div>
    <ol className="my-2 grid list-inside list-decimal gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
      {pick({ ru: ["Пройдите начальный тест без подсказок.", "Откройте первый урок и изучите пример.", "Ответьте на вопросы урока.", "Запишите план, откройте и закройте учебную сделку."], kk: ["Бастапқы тестті кеңессіз тапсырыңыз.", "Алғашқы сабақты ашып, мысалды оқыңыз.", "Сабақ сұрақтарына жауап беріңіз.", "Жоспар жазып, оқу мәмілесін ашыңыз және жабыңыз."], en: ["Take the initial assessment without hints.", "Open the first lesson and study the example.", "Answer the lesson's quiz questions.", "Write a plan, open and close a practice trade."] }, language).map(step => <li key={step}>{step}</li>)}
    </ol>
    <p className="text-sm leading-6 text-muted">{pick({ ru: "Buy открывает лонг, Sell — шорт. После отправки сервер проверит цену, риск и капитал, применит издержки и сохранит сделку. Для выхода нажмите «Закрыть» в журнале. Реальные деньги не используются.", kk: "Buy лонг ашады, Sell — шорт. Жіберілгеннен кейін сервер бағаны, тәуекелді және капиталды тексеріп, шығындарды есептеп, мәмілені сақтайды. Шығу үшін журналда «Жабу» батырмасын басыңыз. Нақты ақша пайдаланылмайды.", en: "Buy opens a long; Sell opens a short. After submission, the server checks price, risk and capital, applies costs and saves the trade. Use Close in the journal to exit. No real money is used." }, language)}</p>
    <Link href="/obuchenie#assessment" className="mt-2 inline-flex min-h-11 items-center text-sm text-accent underline">{t("Начать учебный маршрут")}</Link>
  </aside>;
}
