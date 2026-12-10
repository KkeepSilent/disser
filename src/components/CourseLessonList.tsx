"use client";
import { useEffect, useState } from "react";
import { BookOpen, ArrowUpRight } from "lucide-react";
import { LessonDialog } from "@/components/LessonDialog";
import { useLanguage } from "@/components/LanguageProvider";
import { shuffle, type CourseLesson, type CourseProgress, type LocalizedText } from "@/lib/learning";

export function CourseLessonList() {
  const { language, t } = useLanguage();
  const [lessons, setLessons] = useState<CourseLesson[]>([]);
  const [progress, setProgress] = useState<CourseProgress[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedLesson = lessons.find(lesson => lesson.id === selectedId);
  const selectedMaterial = selectedLesson?.content[language];
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    void fetch("/api/lessons", { cache: "no-store", signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setLessons(data.lessons);
      setProgress(data.progress.filter((p: CourseProgress & { lesson_version: number }) => data.lessons.some((l: CourseLesson) => l.id === p.lesson_id && l.version === p.lesson_version)));
    }).catch(error => { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Не удалось загрузить уроки."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [retry]);
  async function markRead(lesson: CourseLesson) {
    try {
      const response = await fetch(`/api/lessons/${lesson.id}/progress`, { method: "POST" });
      if (!response.ok) throw new Error("Не удалось сохранить прогресс.");
    } catch { setError("Не удалось сохранить прогресс. Проверьте соединение."); }
  }
  return <section className="panel min-w-0 rounded-lg p-4 sm:p-5">
    <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="text-lg font-bold">{t("Учебный маршрут")}</h2><p className="text-sm text-muted">{t("Изучите материал и проверьте себя.")}</p></div><BookOpen className="text-steel" size={22} /></div>
    {loading && <p role="status" className="py-5 text-muted">{t("Загружаем уроки…")}</p>}
    {error && <div role="alert" className="mb-4 rounded-md bg-coral/10 p-3 text-sm text-coral-deep">{t(error)} <button type="button" onClick={() => setRetry(n => n + 1)} className="underline">{t("Повторить")}</button></div>}
    {!loading && !error && !lessons.length && <p>{t("Уроки скоро появятся.")}</p>}
    <div className="grid items-start gap-3 md:grid-cols-2">
      {lessons.map((lesson, index) => {
        const material = lesson.content[language];
        const saved = progress.find(p => p.lesson_id === lesson.id);
        return <button type="button" key={`${lesson.id}:${lesson.version}`} aria-haspopup="dialog" aria-label={`${t("Открыть урок")}: ${material.title}`} onClick={() => { setSelectedId(lesson.id); void markRead(lesson); }} className="notebook-sheet notebook-card min-w-0 rounded-md text-left transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <span className="flex items-start justify-between gap-3"><span><span className="block text-xs font-semibold uppercase tracking-wide text-olive">{t("Модуль")} {index + 1} · {lesson.duration_minutes} {t("мин")}</span><span className="mt-1 block font-display text-lg font-semibold">{material.title}</span></span><ArrowUpRight size={18} aria-hidden="true" className="shrink-0 text-accent" /></span>
            <p className="mt-2 text-sm leading-5 text-muted">{material.description}</p>
            <p className="mt-2 text-xs font-semibold text-steel">{saved?.score !== null && saved?.score !== undefined ? `${t("Результат теста")}: ${saved.score}/${saved.total}` : `${lesson.quiz.length} · ${t("Вопросы для самопроверки")}`}</p>
        </button>;
      })}
    </div>
    {selectedLesson && selectedMaterial && <LessonDialog key={`${selectedLesson.id}:${selectedLesson.version}`} title={selectedMaterial.title} onClose={() => setSelectedId(null)}>
      <div aria-label={`${t("Лекционный материал")}: ${selectedMaterial.title}`} className="space-y-4">
        <p className="rounded-md bg-paper p-3 font-medium">{selectedMaterial.goal}</p>
        {selectedMaterial.sections.map((section, i) => <section key={i}><h4 className="mb-2 font-bold">{section.title}</h4><div className="space-y-2 text-ink/80">{section.paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>{section.points && <ul className="mt-2 list-disc pl-5">{section.points.map((p, i) => <li key={i}>{p}</li>)}</ul>}</section>)}
        <section className="rounded-md bg-paper p-3"><h4 className="font-bold">{t("Учебный пример")}</h4><p>{selectedMaterial.example}</p></section>
        <section><h4 className="font-bold">{t("Практика в симуляторе")}</h4><ol className="list-decimal space-y-1 pl-5">{selectedMaterial.exercise.map((step, i) => <li key={i}>{step}</li>)}</ol></section>
        {selectedMaterial.sources?.length ? <section><h4 className="font-bold">{t("Источники и дополнительное чтение")}</h4>{selectedMaterial.sources.map(source => <p key={source.href}><a className="text-steel underline" href={source.href} target="_blank" rel="noreferrer">{source.title}</a></p>)}</section> : null}
      </div>
      <LessonQuiz lesson={selectedLesson} saved={progress.find(p => p.lesson_id === selectedLesson.id)} onResult={result => setProgress(current => [...current.filter(p => p.lesson_id !== selectedLesson.id), { lesson_id: selectedLesson.id, read_at: new Date().toISOString(), ...result }])} />
    </LessonDialog>}
  </section>;
}

type QuizResult = { score: number; total: number; passed: boolean; feedback: { question_id: string; correct: boolean; correct_option_id: string; explanation: LocalizedText }[] };
function LessonQuiz({ lesson, saved, onResult }: { lesson: CourseLesson; saved?: CourseProgress; onResult: (result: QuizResult) => void }) {
  const { language, t } = useLanguage();
  const [questions, setQuestions] = useState(() => shuffle(lesson.quiz).map(q => ({ ...q, options: shuffle(q.options) })));
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch(`/api/lessons/${lesson.id}/attempts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version: lesson.version, answers: questions.map(q => ({ question_id: q.id, option_id: answers[q.id] })) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setResult(data); onResult(data);
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось проверить тест."); }
    finally { setPending(false); }
  }
  return <form onSubmit={submit} className="space-y-4 border-t border-ink/15 pt-4">
    <h4 className="font-bold">{t("Проверьте себя")}</h4>
    {saved && !result && saved.score !== null && <p className="text-muted">{t("Сохранённый результат")}: {saved.score}/{saved.total}</p>}
    {questions.map((q, index) => {
      const feedback = result?.feedback.find(f => f.question_id === q.id);
      return <fieldset key={q.id} disabled={pending || Boolean(result)} className="min-w-0"><legend className="mb-2 font-semibold">{index + 1}. {q.prompt[language]}</legend><div className="grid gap-2 sm:grid-cols-2">
        {q.options.map(option => <label key={option.id} className={`flex min-h-11 cursor-pointer items-start gap-2 rounded-md border p-3 leading-5 ${answers[q.id] === option.id ? "border-steel bg-steel/10" : "border-ink/15"}`}>
          <input type="radio" name={`${lesson.id}-${q.id}`} value={option.id} checked={answers[q.id] === option.id} onChange={() => setAnswers(a => ({ ...a, [q.id]: option.id }))} required className="mt-1 shrink-0 accent-steel" /><span>{option.text[language]}</span>
        </label>)}
      </div>{feedback && <p className={`mt-2 rounded-md p-2 ${feedback.correct ? "bg-mint/20 text-ink" : "bg-coral/10 text-coral-deep"}`}>{t(feedback.correct ? "Верно." : "Неверно.")} {feedback.explanation[language]}</p>}</fieldset>;
    })}
    {error && <p role="alert" className="text-coral-deep">{t(error)}</p>}
    {result ? <div role="status"><p className="font-semibold">{t("Результат теста")}: {result.score}/{result.total}. {t(result.passed ? "Тест пройден." : "Повторите материал и попробуйте ещё раз.")}</p><button type="button" className="mt-2 min-h-11 rounded-md border border-ink/20 px-4" onClick={() => { setResult(null); setAnswers({}); setQuestions(shuffle(lesson.quiz).map(q => ({ ...q, options: shuffle(q.options) }))); }}>{t("Пройти ещё раз")}</button></div>
      : <button disabled={pending || questions.some(q => !answers[q.id])} className="min-h-11 rounded-md bg-accent px-4 font-semibold text-white disabled:opacity-50">{t(pending ? "Проверяем…" : "Проверить ответы")}</button>}
  </form>;
}
