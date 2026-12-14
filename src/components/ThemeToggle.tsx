"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";

export function ThemeToggle() {
  const { t } = useLanguage();
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  function toggle() {
    const next = !dark; setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try { localStorage.setItem("trademind_theme", next ? "dark" : "light"); } catch {}
  }
  return <button type="button" aria-pressed={dark} className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 hover:bg-paper" onClick={toggle}>{dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}{t(dark ? "Светлая тема" : "Тёмная тема")}</button>;
}
