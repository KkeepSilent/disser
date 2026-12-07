import type { Language } from "@/lib/translations";

export function formatMoney(value: number, language: Language = "ru") {
  return `${value < 0 ? "−" : ""}$${Math.abs(value).toLocaleString(language === "en" ? "en-US" : "ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPercent(value: number, digits = 2, language: Language = "ru") {
  return `${value.toLocaleString(language === "en" ? "en-US" : "ru-RU", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

export function formatSignedMoney(value: number, language: Language = "ru") {
  return `${value < 0 ? "−" : "+"}${formatMoney(Math.abs(value), language)}`;
}
