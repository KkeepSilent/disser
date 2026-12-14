"use client";
import { useEffect, useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";

export function CookieBanner({ analyticsEnabled = false, onAccept }: { analyticsEnabled?: boolean; onAccept?: () => void }) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!analyticsEnabled) return;
    try { const saved = localStorage.getItem("trademind_analytics_consent"); setVisible(!saved); if (saved === "accepted") onAccept?.(); } catch { setVisible(true); }
  }, [analyticsEnabled, onAccept]);
  function choose(accepted: boolean) { try { localStorage.setItem("trademind_analytics_consent", accepted ? "accepted" : "rejected"); } catch {} setVisible(false); if (accepted) onAccept?.(); }
  return visible ? <aside aria-label={t("Настройки cookie")} className="panel fixed inset-x-4 bottom-4 z-50 rounded-lg p-5"><p>{t("Разрешить необязательную аналитику? Необходимые cookie входа работают независимо от выбора.")}</p><div className="mt-3 flex gap-3"><button className="min-h-11 rounded-md border border-ink/20 px-4" onClick={() => choose(false)}>{t("Отклонить")}</button><button className="min-h-11 rounded-md bg-accent px-4 text-white" onClick={() => choose(true)}>{t("Разрешить")}</button></div></aside> : null;
}
