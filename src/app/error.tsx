"use client";
import { useEffect } from "react";
import { captureClientError } from "@/lib/sentry";
import { useLanguage } from "@/components/LanguageProvider";
import { pick } from "@/lib/translations";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { language } = useLanguage();
  useEffect(() => captureClientError(error), [error]);
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 text-center">
      <p className="text-sm font-semibold uppercase tracking-wide text-coral-deep">TradeMind Education</p>
      <h1 className="mt-3 text-2xl font-bold">{pick({ ru: "Не удалось загрузить страницу", kk: "Бетті жүктеу мүмкін болмады", en: "The page could not be loaded" }, language)}</h1>
      <p className="mt-2 text-sm text-ink/65">{pick({ ru: "Попробуйте обновить экран. Если ошибка повторится, войдите в систему заново.", kk: "Экранды жаңартып көріңіз. Қате қайталанса, жүйеге қайта кіріңіз.", en: "Try refreshing the screen. If the error persists, sign in again." }, language)}</p>
      <button className="mt-5 h-10 rounded-md bg-accent px-5 text-sm font-semibold text-white" onClick={() => reset()} type="button">
        {pick({ ru: "Попробовать снова", kk: "Қайта көру", en: "Try again" }, language)}
      </button>
    </main>
  );
}
