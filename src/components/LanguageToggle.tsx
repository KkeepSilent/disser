"use client";
import { useLanguage } from "@/components/LanguageProvider";

export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();
  return <button type="button" className="inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-md border border-ink/15 bg-white hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-steel"
    aria-label={language === "ru" ? "Русский: переключить на английский" : "English: switch to Russian"}
    title={language === "ru" ? "Русский → English" : "English → Русский"} onClick={() => setLanguage(language === "ru" ? "en" : "ru")}>
    <svg aria-hidden="true" viewBox="0 0 30 20" width="30" height="20" className="overflow-hidden rounded-sm ring-1 ring-ink/10">
      {language === "ru" ? <><path fill="#fff" d="M0 0h30v20H0z" /><path fill="#0039a6" d="M0 6.667h30v6.666H0z" /><path fill="#d52b1e" d="M0 13.333h30V20H0z" /></> : <>
        <path fill="#012169" d="M0 0h30v20H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 30 20M30 0 0 20" /><path stroke="#c8102e" strokeWidth="1.8" d="m0 0 30 20M30 0 0 20" /><path stroke="#fff" strokeWidth="7" d="M15 0v20M0 10h30" /><path stroke="#c8102e" strokeWidth="4" d="M15 0v20M0 10h30" />
      </>}
    </svg>
  </button>;
}
