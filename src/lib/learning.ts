import type { LessonVideo } from "./lesson-video";

// kk (казахский) необязателен: без перевода показывается русский текст.
export type LocalizedText = { ru: string; en: string; kk?: string };
export type LessonMaterial = {
  title: string;
  description: string;
  goal: string;
  sections: { title: string; paragraphs: string[]; points?: string[] }[];
  example: string;
  exercise: string[];
  sources?: { title: string; href: string }[];
};
export type QuizQuestion = {
  id: string;
  prompt: LocalizedText;
  options: { id: string; text: LocalizedText }[];
};
export type EditableQuestion = QuizQuestion & { correct_option_id: string; explanation: LocalizedText };
export type CourseLesson = {
  id: string;
  slug: string;
  position: number;
  duration_minutes: number;
  published: boolean;
  version: number;
  content: { ru: LessonMaterial; en: LessonMaterial; kk?: LessonMaterial };
  quiz: QuizQuestion[];
  video?: LessonVideo | null;
  locked?: boolean;
  question_count?: number;
};
export type EditableLesson = Omit<CourseLesson, "quiz"> & { quiz: EditableQuestion[] };
export type CourseProgress = { lesson_id: string; read_at: string; score: number | null; total: number | null; passed: boolean; lesson_version?: number; practice_completed_at?: string | null };

export function shuffle<T>(values: readonly T[], random: () => number = Math.random): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function publicLesson(lesson: EditableLesson): CourseLesson {
  return { ...lesson, quiz: lesson.quiz.map(({ id, prompt, options }) => ({ id, prompt, options })) };
}

export function validateLesson(value: unknown): Omit<EditableLesson, "id" | "version"> {
  if (JSON.stringify(value)?.length > 750000) throw new Error("Урок слишком большой.");
  const data = value as Omit<EditableLesson, "id" | "version">;
  const text = (v: unknown, max = 12000) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
  if (!data || !/^[a-z0-9-]{2,64}$/.test(data.slug) || !Number.isInteger(data.position) || data.position < 0 || data.position > 10000
    || !Number.isInteger(data.duration_minutes) || data.duration_minutes < 1 || data.duration_minutes > 240 || typeof data.published !== "boolean") throw new Error("Проверьте код, порядок и длительность урока.");
  // Казахская версия необязательна, но если она есть, то должна быть полной: и материал, и весь тест.
  const hasKazakh = data.content?.kk !== undefined && data.content?.kk !== null;
  const localized = (v: LocalizedText) => v && text(v.ru) && text(v.en) && (!hasKazakh || text(v.kk));
  for (const language of hasKazakh ? ["ru", "en", "kk"] as const : ["ru", "en"] as const) {
    const material = data.content?.[language];
    if (!material || !text(material.title, 160) || !text(material.description, 1000) || !text(material.goal) || !text(material.example)
      || !Array.isArray(material.sections) || !material.sections.length || material.sections.length > 20
      || !Array.isArray(material.exercise) || !material.exercise.length || !material.exercise.every(v => text(v))) throw new Error(language === "kk" ? "Заполните казахскую версию урока полностью или удалите её." : "Заполните материал урока на русском и английском.");
    for (const section of material.sections) {
      if (!text(section.title, 160) || !Array.isArray(section.paragraphs) || !section.paragraphs.length || !section.paragraphs.every(v => text(v))
        || (section.points !== undefined && (!Array.isArray(section.points) || !section.points.every(v => text(v))))) throw new Error("Проверьте разделы лекции.");
    }
    if (material.sources && (!Array.isArray(material.sources) || material.sources.some(source => !text(source.title, 160) || !/^https:\/\//.test(source.href)))) throw new Error("Источники должны содержать название и HTTPS-ссылку.");
  }
  if (!Array.isArray(data.quiz) || !data.quiz.length || data.quiz.length > 20 || new Set(data.quiz.map(q => q.id)).size !== data.quiz.length) throw new Error("Добавьте от 1 до 20 вопросов с уникальными кодами.");
  for (const q of data.quiz) {
    if (!text(q.id, 64) || !localized(q.prompt) || !localized(q.explanation) || !Array.isArray(q.options) || q.options.length !== 4
      || new Set(q.options.map(o => o.id)).size !== 4 || !q.options.every(o => text(o.id, 64) && localized(o.text))
      || !q.options.some(o => o.id === q.correct_option_id)) throw new Error(hasKazakh ? "В каждом вопросе нужны четыре разных варианта и один правильный ответ; при казахской версии — тексты на трёх языках." : "В каждом вопросе нужны четыре разных варианта и один правильный ответ на двух языках.");
  }
  return { slug: data.slug, position: data.position, duration_minutes: data.duration_minutes, published: data.published, content: data.content, quiz: data.quiz };
}
