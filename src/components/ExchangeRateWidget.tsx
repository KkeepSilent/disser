"use client";
import { ContentPreview } from "@/components/ContentPreview";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import type { ExchangeRates } from "@/lib/exchange-rates";
export function ExchangeRateWidget() {
  const { t, language } = useLanguage();
  const [data, setData] = useState<ExchangeRates | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/exchange-rates?base=USD", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
        if (!response.ok) throw new Error();
        setData(await response.json()); setFailed(false);
      } catch { if (!controller.signal.aborted) setFailed(true); }
    }
    void load(); const timer = setInterval(() => void load(), 60000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  const number = (value: number) => value.toLocaleString(language === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: 4 });
  return <aside aria-label={t("Курсы валют")} className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-md bg-paper px-3 py-2 text-xs text-muted">
    <p>{t("Курсы валют")}: {data ? `1 USD = ${number(data.rates.EUR)} EUR · ${number(data.rates.CNY)} CNY` : failed ? t("Курсы временно недоступны.") : <ContentPreview compact />}{data && <> · {t("Данные от")} {new Date(data.updated_at).toLocaleDateString(language === "en" ? "en-US" : "ru-RU", { timeZone: "UTC" })}</>}{failed && data && <> · {t("Не удалось обновить курсы")}</>}</p>
    <a href="https://www.exchangerate-api.com" target="_blank" rel="noreferrer" className="underline">Rates by ExchangeRate-API</a>
  </aside>;
}
