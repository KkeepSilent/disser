"use client";

import { BookOpen, ChevronDown } from "lucide-react";
import { lessons } from "@/data/lessons";
import { lessonMaterials } from "@/data/lesson-materials";
import { useLanguage } from "@/components/LanguageProvider";

export function LessonList() {
  const { language, t } = useLanguage();
  return (
    <section className="panel min-w-0 rounded-lg p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t("Учебный маршрут")}</h2>
          <p className="text-sm text-ink/70">{t("Короткие модули для первого MVP.")}</p>
        </div>
        <BookOpen className="shrink-0 text-steel" size={22} />
      </div>
      <div className="space-y-3">
        {lessons.map((lesson, index) => {
          const material = lessonMaterials[lesson.slug][language];
          return (
            <details className="group rounded-md border border-ink/10 bg-white" key={lesson.slug}>
              <summary className="cursor-pointer list-none rounded-md p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-steel">
                <div className="mb-2 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-steel">{t("Модуль")} {index + 1} · {lesson.duration.replace("мин", t("мин"))}</p>
                    <h3 className="mt-1 font-semibold">{t(lesson.title)}</h3>
                  </div>
                  <ChevronDown size={18} className="shrink-0 text-steel transition-transform group-open:rotate-180" aria-hidden="true" />
                </div>
                <p className="text-sm leading-6 text-ink/70">{t(lesson.description)}</p>
                <span className="mt-2 inline-block text-xs font-semibold text-steel">{t("Открыть урок")}</span>
              </summary>
              <div className="space-y-5 border-t border-ink/10 p-4 text-sm leading-6" aria-label={`${t("Лекционный материал")}: ${t(lesson.title)}`}>
                <p className="rounded-md bg-paper p-3 font-medium">{material.goal}</p>
                {material.sections.map((section) => <section key={section.title}>
                  <h4 className="mb-2 font-bold">{section.title}</h4>
                  <div className="space-y-2 text-ink/80">{section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
                  {section.points && <ul className="mt-2 list-disc space-y-1 pl-5">{section.points.map((point) => <li key={point}>{point}</li>)}</ul>}
                </section>)}
                <section className="rounded-md border border-steel/20 bg-paper/60 p-3">
                  <h4 className="mb-1 font-bold">{t("Учебный пример")}</h4><p>{material.example}</p>
                </section>
                <section>
                  <h4 className="mb-2 font-bold">{t("Практика в симуляторе")}</h4>
                  <ol className="list-decimal space-y-2 pl-5">{material.exercise.map((step) => <li key={step}>{step}</li>)}</ol>
                </section>
                <section>
                  <h4 className="mb-2 font-bold">{t("Проверьте себя")}</h4>
                  <p>{material.question}</p>
                  <details className="mt-2 rounded-md border border-ink/15 p-3">
                    <summary className="cursor-pointer font-semibold text-steel">{t("Показать ответ")}</summary>
                    <p className="mt-2">{material.answer}</p>
                  </details>
                </section>
                {material.sources && <section>
                  <h4 className="mb-2 font-bold">{t("Источники и дополнительное чтение")}</h4>
                  <ul className="space-y-1">{material.sources.map((source) => <li key={source.href}><a className="text-steel underline underline-offset-2" href={source.href} target="_blank" rel="noreferrer">{source.title}</a></li>)}</ul>
                </section>}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}
