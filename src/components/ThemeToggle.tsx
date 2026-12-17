"use client";
import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { usePreferences } from "@/components/PreferencesProvider";

export function ThemeToggle() {
  const { t } = useLanguage();
  const { preferences, authenticated, pending, savePreferences } = usePreferences();
  const dark = preferences.theme === "dark";
  const [error, setError] = useState("");
  async function toggle() {
    setError("");
    const theme = dark ? "light" : "dark";
    if (!authenticated) return;
    try { await savePreferences({ ...preferences, theme }); } catch { setError("Не удалось сохранить настройки."); }
  }
  if (!authenticated) return null;
  return <span><button type="button" disabled={pending} aria-pressed={dark} className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 hover:bg-paper disabled:opacity-50" onClick={() => void toggle()}>{dark ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}{t(dark ? "Светлая тема" : "Тёмная тема")}</button>{error && <span role="alert" className="text-xs text-coral-deep">{t(error)}</span>}</span>;
}
