"use client";
import { useLanguage } from "@/components/LanguageProvider";
import { isLanguage, languageNames, languages, type Language } from "@/lib/translations";

const labels: Record<Language, string> = { ru: "Язык интерфейса", kk: "Интерфейс тілі", en: "Interface language" };

// Кнопка того же размера, что и раньше (флаг 44×48), поверх неё — прозрачный нативный список.
// Нативный <select> даёт удобный выбор на телефоне и доступность с клавиатуры и экранного диктора.
export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();
  return <label className="relative inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-md bg-white shadow-sm hover:bg-paper focus-within:outline focus-within:outline-2 focus-within:outline-accent"
    title={`${labels[language]}: ${languageNames[language]}`}>
    <span className="sr-only">{labels[language]}</span>
    <Flag language={language} />
    <select value={language} onChange={event => { if (isLanguage(event.target.value)) setLanguage(event.target.value); }}
      className="absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0">
      {languages.map(value => <option key={value} value={value} lang={value}>{languageNames[value]}</option>)}
    </select>
  </label>;
}

function Flag({ language }: { language: Language }) {
  return <svg aria-hidden="true" viewBox="0 0 30 20" width="30" height="20" className="overflow-hidden rounded-sm ring-1 ring-ink/10">
    {language === "ru" && <><path fill="#fff" d="M0 0h30v20H0z" /><path fill="#0039a6" d="M0 6.667h30v6.666H0z" /><path fill="#d52b1e" d="M0 13.333h30V20H0z" /></>}
    {language === "kk" && <>
      <path fill="#00afca" d="M0 0h30v20H0z" />
      <g fill="#fec50c">
        <circle cx="16" cy="8.5" r="3" />
        {Array.from({ length: 16 }, (_, i) => <path key={i} d="M15.6 3.6h.8l-.4-1.4z" transform={`rotate(${i * 22.5} 16 8.5)`} />)}
        <path d="M10.5 14.2c2 1.2 3.6 1.6 5.5 1.6s3.5-.4 5.5-1.6c-1.8.4-3.6.4-5.5-.6-1.9 1-3.7 1-5.5.6z" />
        <path d="M2 2h1.2v16H2zM3.6 3.5h.7v1.2h-.7zm0 3h.7v1.2h-.7zm0 3h.7v1.2h-.7zm0 3h.7v1.2h-.7zm0 3h.7v1.2h-.7z" />
      </g>
    </>}
    {language === "en" && <>
      <path fill="#012169" d="M0 0h30v20H0z" /><path stroke="#fff" strokeWidth="4" d="m0 0 30 20M30 0 0 20" /><path stroke="#c8102e" strokeWidth="1.8" d="m0 0 30 20M30 0 0 20" /><path stroke="#fff" strokeWidth="7" d="M15 0v20M0 10h30" /><path stroke="#c8102e" strokeWidth="4" d="M15 0v20M0 10h30" />
    </>}
  </svg>;
}
