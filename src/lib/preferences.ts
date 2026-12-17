import type { Currency } from "@/lib/exchange-rates";
export type UserPreferences = { currency: Currency; theme: "light" | "dark"; date_range: "1D" | "7D" | "30D" | "1M"; refresh_interval: "1s" | "5s" | "15s" };
export const defaultPreferences: UserPreferences = { currency: "USD", theme: "light", date_range: "7D", refresh_interval: "1s" };
export function preferencesInput(value: unknown): UserPreferences {
  const data = value as UserPreferences | null;
  if (!data || Array.isArray(data) || typeof data !== "object" || Object.keys(data).length !== 4
    || !["USD", "EUR", "CNY"].includes(data.currency) || !["light", "dark"].includes(data.theme)
    || !["1D", "7D", "30D", "1M"].includes(data.date_range) || !["1s", "5s", "15s"].includes(data.refresh_interval)) throw new Error("Проверьте настройки аккаунта.");
  return { currency: data.currency, theme: data.theme, date_range: data.date_range, refresh_interval: data.refresh_interval };
}
export function historyDays(range: UserPreferences["date_range"], now = new Date()) {
  return range === "1M" ? now.getUTCDate() : range === "1D" ? 1 : range === "7D" ? 7 : 30;
}
export const refreshMilliseconds = (interval: UserPreferences["refresh_interval"]) => interval === "15s" ? 15000 : interval === "5s" ? 5000 : 1000;
