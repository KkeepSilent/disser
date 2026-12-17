"use client";
import { useLanguage } from "@/components/LanguageProvider";
export function ContentPreview({ count = 1, compact = false }: { count?: number; compact?: boolean }) {
  const { t } = useLanguage();
  if (compact) return <span role="status" aria-label={t("Подготавливаем содержимое")} className="inline-flex align-middle"><span aria-hidden className="h-4 w-40 animate-pulse rounded bg-olive/15 motion-reduce:animate-none" /></span>;
  return <div role="status" aria-label={t("Подготавливаем содержимое")} className="grid w-full gap-4 sm:grid-cols-2"><div className="sr-only">{t("Подготавливаем содержимое")}</div>{Array.from({ length: count }, (_, index) => <div key={index} aria-hidden className="min-h-36 animate-pulse rounded-lg bg-paper p-5 motion-reduce:animate-none"><div className="mb-5 h-5 w-2/3 rounded bg-olive/20" /><div className="mb-3 h-3 w-full rounded bg-olive/10" /><div className="mb-3 h-3 w-5/6 rounded bg-olive/10" /><div className="h-3 w-1/2 rounded bg-olive/10" /></div>)}</div>;
}
