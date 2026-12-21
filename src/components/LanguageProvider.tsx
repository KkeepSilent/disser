"use client";

import { localeOf } from "@/lib/translations";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { initialLanguage, translate, type Language } from "@/lib/translations";
import { formatMoney, formatPercent, formatSignedMoney } from "@/lib/format";
import { usePreferences } from "@/components/PreferencesProvider";

const LanguageContext = createContext<{
  language: Language;
  setLanguage: (language: Language) => void;
  t: (text: string) => string;
  formatMoney: (value: number) => string;
  formatPercent: (value: number, digits?: number) => string;
  formatSignedMoney: (value: number) => string;
}>({ language: "ru", setLanguage: () => undefined, t: (text) => text, formatMoney, formatPercent, formatSignedMoney });

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, updateLanguage] = useState<Language>("ru");
  const { preferences, rate } = usePreferences();
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem("trademind-language");
    } catch {}
    updateLanguage(initialLanguage(navigator.language, saved));
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const setLanguage = useCallback((next: Language) => {
    updateLanguage(next);
    try { localStorage.setItem("trademind-language", next); } catch {}
  }, []);
  const value = useMemo(() => ({
    language, setLanguage, t: (text: string) => translate(text, language),
    formatMoney: (value: number) => rate !== null && preferences.currency !== "USD" ? `${value < 0 ? "−" : ""}${preferences.currency === "EUR" ? "€" : "CN¥"}${(Math.abs(value) * rate).toLocaleString(localeOf(language), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : formatMoney(value, language),
    formatPercent: (value: number, digits = 2) => formatPercent(value, digits, language),
    formatSignedMoney: (value: number) => rate !== null && preferences.currency !== "USD" ? `${value < 0 ? "−" : "+"}${preferences.currency === "EUR" ? "€" : "CN¥"}${(Math.abs(value) * rate).toLocaleString(localeOf(language), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : formatSignedMoney(value, language)
  }), [language, setLanguage, preferences.currency, rate]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
