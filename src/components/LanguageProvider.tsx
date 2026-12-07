"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { translate, type Language } from "@/lib/translations";
import { formatMoney, formatPercent, formatSignedMoney } from "@/lib/format";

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
  useEffect(() => {
    try {
      const saved = localStorage.getItem("trademind-language");
      if (saved === "ru" || saved === "en") updateLanguage(saved);
    } catch {}
  }, []);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const setLanguage = useCallback((next: Language) => {
    updateLanguage(next);
    try { localStorage.setItem("trademind-language", next); } catch {}
  }, []);
  const value = useMemo(() => ({
    language, setLanguage, t: (text: string) => translate(text, language),
    formatMoney: (value: number) => formatMoney(value, language),
    formatPercent: (value: number, digits = 2) => formatPercent(value, digits, language),
    formatSignedMoney: (value: number) => formatSignedMoney(value, language)
  }), [language, setLanguage]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
