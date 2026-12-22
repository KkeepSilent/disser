"use client";
import { clientExchangeRates } from "@/lib/client-exchange-rates";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { defaultPreferences, type UserPreferences } from "@/lib/preferences";
import type { ExchangeRates } from "@/lib/exchange-rates";
const PreferencesContext = createContext<{
  preferences: UserPreferences; authenticated: boolean; pending: boolean; rate: number | null; rateFailed: boolean;
  savePreferences: (value: UserPreferences) => Promise<void>;
}>({ preferences: defaultPreferences, authenticated: false, pending: false, rate: 1, rateFailed: false, savePreferences: async () => undefined });

function applyTheme(theme: UserPreferences["theme"]) {
  document.documentElement.classList.toggle("dark", theme === "dark");
}
export function PreferencesProvider({ children, initial }: { children: React.ReactNode; initial?: UserPreferences | null }) {
  const [preferences, setPreferences] = useState(initial ?? defaultPreferences), [authenticated, setAuthenticated] = useState(Boolean(initial)), [pending, setPending] = useState(false);
  const [rateFailed, setRateFailed] = useState(false);
  const [rates, setRates] = useState<ExchangeRates | null>(null);
  useEffect(() => { setPreferences(initial ?? defaultPreferences); setAuthenticated(Boolean(initial)); applyTheme(initial?.theme ?? defaultPreferences.theme); }, [initial]);
  useEffect(() => {
    setRateFailed(false);
    if (!authenticated || preferences.currency === "USD") return;
    const controller = new AbortController();
    async function load() {
      try {
        const data = await clientExchangeRates(); if (controller.signal.aborted) return;
        setRates(data); setRateFailed(false);
      } catch { if (!controller.signal.aborted) { setRates(null); setRateFailed(true); } }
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
  const value = useMemo(() => ({ preferences, authenticated, pending, rateFailed, rate: preferences.currency === "USD" ? 1 : rates?.rates[preferences.currency] ?? null, savePreferences }), [preferences, authenticated, pending, rates, rateFailed, savePreferences]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}
export function usePreferences() { return useContext(PreferencesContext); }
