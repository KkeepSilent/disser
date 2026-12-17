"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { defaultPreferences, type UserPreferences } from "@/lib/preferences";
import type { ExchangeRates } from "@/lib/exchange-rates";
const PreferencesContext = createContext<{
  preferences: UserPreferences; authenticated: boolean; pending: boolean; rate: number | null;
  savePreferences: (value: UserPreferences) => Promise<void>;
}>({ preferences: defaultPreferences, authenticated: false, pending: false, rate: 1, savePreferences: async () => undefined });

function applyTheme(theme: UserPreferences["theme"]) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}
export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [preferences, setPreferences] = useState(defaultPreferences), [authenticated, setAuthenticated] = useState(false), [pending, setPending] = useState(false);
  const [rates, setRates] = useState<ExchangeRates | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/account/preferences", { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) return;
      const { preferences: saved } = await response.json();
      if (!controller.signal.aborted) { setPreferences(saved); setAuthenticated(true); applyTheme(saved.theme); }
    }).catch(() => undefined);
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (!authenticated || preferences.currency === "USD") return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/exchange-rates?base=USD", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
        if (!response.ok) throw new Error();
        setRates(await response.json());
      } catch { if (!controller.signal.aborted) setRates(null); }
    }
    void load(); const timer = setInterval(() => void load(), 60000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [authenticated, preferences.currency]);
  const savePreferences = useCallback(async (value: UserPreferences) => {
    setPending(true);
    try {
      const response = await fetch("/api/account/preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value), signal: AbortSignal.timeout(15000) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error ?? "Не удалось сохранить настройки.");
      setPreferences(data.preferences); setAuthenticated(true); applyTheme(data.preferences.theme);
    } finally { setPending(false); }
  }, []);
  const value = useMemo(() => ({ preferences, authenticated, pending, rate: preferences.currency === "USD" ? 1 : rates?.rates[preferences.currency] ?? null, savePreferences }), [preferences, authenticated, pending, rates, savePreferences]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}
export function usePreferences() { return useContext(PreferencesContext); }
