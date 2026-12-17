"use client";

import { useLanguage } from "@/components/LanguageProvider";
import { Brain, ShieldAlert } from "lucide-react";
import type { MentorFeedback } from "@/lib/types";
import Link from "next/link";

type MentorPanelProps = {
  feedback: MentorFeedback[];
};

const lessonTitles: Record<string, string> = { "risk-basics": "Риск до доходности", orders: "Market, limit и stop-loss", discipline: "Дисциплина сделки" };

export function MentorPanel({ feedback }: MentorPanelProps) {
  const { t } = useLanguage();
  return (
    <section className="panel min-h-full min-w-0 rounded-lg p-5" aria-label={t("Наставник")}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t("Наставник")}</h2>
        </div>
        <Brain className="text-olive" size={23} />
      </div>

      {feedback.length === 0 ? (
        <div className="rounded-md bg-paper p-4 text-sm leading-6 text-muted">{t("Открой учебную сделку, и наставник оценит риск, стоп-лосс и дисциплину.")}</div>
      ) : (
        <div className="space-y-3">
          {feedback.map((item, index) => (
            <article className="rounded-md bg-paper/70 p-4" key={`${item.title}-${index}`}>
              <div className="mb-2 flex items-center gap-2">
                <ShieldAlert size={17} className="text-coral-deep" />
                <h3 className="font-semibold">{t(item.title)}</h3>
              </div>
              <p className="text-sm leading-6 text-muted">{t(item.message)}</p>
              {item.lessonSlug && <Link className="mt-2 inline-flex min-h-11 items-center text-sm text-accent underline" href={`/obuchenie?lesson=${item.lessonSlug}`}>{t("Проверить принцип в уроке")}: {t(lessonTitles[item.lessonSlug] ?? item.lessonSlug)}</Link>}
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label={`${t("Риск")}: ${item.riskScore} / 100`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(item.riskScore, 100))}>
                <div
                  className="h-full rounded-full bg-accent/70"
                  style={{ width: `${Math.max(0, Math.min(item.riskScore, 100))}%` }}
                />
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="mt-4 text-xs leading-5 text-muted">{t("Наставник применяет учебные правила, а не прогнозирует рынок. Он может не учитывать контекст сделки: проверьте принцип в уроке. Это не инвестиционная рекомендация.")}</p>
    </section>
  );
}
