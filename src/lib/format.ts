import { localeOf, type Language } from "@/lib/translations";

export function formatMoney(value: number, language: Language = "ru") {
  return `${value < 0 ? "−" : ""}$${Math.abs(value).toLocaleString(localeOf(language), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatSpotUsd(value: number, language: Language) {
  return value.toLocaleString(localeOf(language), {
    style: "currency", currency: "USD", maximumFractionDigits: value < 1 ? 6 : 2
  });
}

export function formatPercent(value: number, digits = 2, language: Language = "ru") {
  return `${value.toLocaleString(localeOf(language), { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

export function formatSignedMoney(value: number, language: Language = "ru") {
  return `${value < 0 ? "−" : "+"}${formatMoney(Math.abs(value), language)}`;
}
