import { validateLesson, type EditableLesson, type LessonMaterial } from "./learning";

export type LessonLanguage = "ru" | "en";
export type TranslationTarget = LessonLanguage | "kk";

export function mapMaterial(material: LessonMaterial, map: (text: string) => string): LessonMaterial {
  return {
    title: map(material.title), description: map(material.description), goal: map(material.goal),
    sections: material.sections.map(section => ({
      title: map(section.title), paragraphs: section.paragraphs.map(map),
      ...(section.points ? { points: section.points.map(map) } : {})
    })),
    example: map(material.example), exercise: material.exercise.map(map),
    ...(material.sources ? { sources: material.sources.map(source => ({ ...source, title: map(source.title) })) } : {})
  };
}

// Validate the complete original before sending any text to a translation service.
export function prepareLessonTranslation(value: unknown, source: LessonLanguage): EditableLesson {
  if (source !== "ru" && source !== "en") throw new Error("Выберите язык оригинала.");
  if (!value || typeof value !== "object" || JSON.stringify(value).length > 750000) throw new Error("Некорректный урок.");
  const draft = structuredClone(value) as EditableLesson;
  const material = draft.content?.[source];
  if (!material || !Array.isArray(draft.quiz)) throw new Error("Заполните материал и тест на языке оригинала.");
  draft.content = { ru: material, en: material };
  draft.quiz = draft.quiz.map(question => ({
    ...question,
    prompt: { ru: question?.prompt?.[source], en: question?.prompt?.[source] },
    explanation: { ru: question?.explanation?.[source], en: question?.explanation?.[source] },
    options: Array.isArray(question?.options) ? question.options.map(option => ({ ...option, text: { ru: option?.text?.[source], en: option?.text?.[source] } })) : []
  }));
  return { ...draft, ...validateLesson(draft) };
}

/**
 * Перевод урока. Без target: вторая версия ru↔en строится из оригинала (существующая казахская сохраняется).
 * target "kk": русская и английская версии должны быть уже готовы, казахская создаётся из выбранного оригинала.
 */
export async function translateLesson(value: unknown, source: LessonLanguage, translate: (texts: string[], source: LessonLanguage, target: TranslationTarget) => Promise<string[]>, requested?: TranslationTarget): Promise<EditableLesson> {
  const target: TranslationTarget = requested === "kk" ? "kk" : source === "ru" ? "en" : "ru";
  const original = value as Partial<EditableLesson> | null;
  const draft = target === "kk" ? prepareKazakhTranslation(value) : prepareLessonTranslation(value, source);
  if (target !== "kk" && original?.content?.kk) keepKazakh(draft, original as EditableLesson);
  const unique = new Set<string>();
  const collect = (text: string) => { unique.add(text); return text; };
  mapMaterial(draft.content[source], collect);
  for (const question of draft.quiz) {
    collect(question.prompt[source]); collect(question.explanation[source]);
    question.options.forEach(option => collect(option.text[source]));
  }
  const texts = Array.from(unique);
  if (texts.reduce((sum, text) => sum + text.length, 0) > 20000) throw new Error("Для автоперевода разделите материал на уроки до 20 000 символов.");
  const results = await translate(texts, source, target);
  if (results.length !== texts.length || results.some(text => typeof text !== "string" || !text.trim())) throw new Error("Сервис вернул неполный перевод. Повторите попытку.");
  const dictionary = new Map(texts.map((text, i) => [text, results[i]]));
  const translated = (text: string) => dictionary.get(text)!;
  draft.content = { ...draft.content, [target]: mapMaterial(draft.content[source], translated) };
  draft.quiz = draft.quiz.map(question => ({
    ...question,
    prompt: { ...question.prompt, [target]: translated(question.prompt[source]) },
    explanation: { ...question.explanation, [target]: translated(question.explanation[source]) },
    options: question.options.map(option => ({ ...option, text: { ...option.text, [target]: translated(option.text[source]) } }))
  }));
  validateLesson(draft);
  return draft;
}

// Существующую казахскую версию не трогаем при пересборке ru/en.
function keepKazakh(draft: EditableLesson, original: EditableLesson) {
  draft.content = { ...draft.content, kk: original.content.kk };
  draft.quiz = draft.quiz.map(question => {
    const before = original.quiz.find(item => item.id === question.id);
    const option = (id: string) => before?.options.find(item => item.id === id)?.text.kk;
    return { ...question, prompt: { ...question.prompt, kk: before?.prompt.kk }, explanation: { ...question.explanation, kk: before?.explanation.kk }, options: question.options.map(item => ({ ...item, text: { ...item.text, kk: option(item.id) } })) };
  });
}

// Для казахского перевода русская и английская версии должны быть заполнены и проверены.
function prepareKazakhTranslation(value: unknown): EditableLesson {
  if (!value || typeof value !== "object" || JSON.stringify(value).length > 750000) throw new Error("Некорректный урок.");
  const draft = structuredClone(value) as EditableLesson;
  if (draft.content) delete draft.content.kk;
  if (Array.isArray(draft.quiz)) draft.quiz.forEach(question => { delete question?.prompt?.kk; delete question?.explanation?.kk; question?.options?.forEach(option => { delete option?.text?.kk; }); });
  return { ...draft, ...validateLesson(draft) };
}

// MyMemory accepts at most 500 UTF-8 bytes per segment, including Cyrillic.
export function splitTranslationText(text: string): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  const encoder = new TextEncoder();
  while (rest) {
    let end = 0, bytes = 0;
    for (const character of rest) {
      const size = encoder.encode(character).length;
      if (bytes + size > 480) break;
      bytes += size; end += character.length;
    }
    if (end < rest.length) {
      const space = rest.lastIndexOf(" ", end);
      if (space > end / 2) end = space;
    }
    chunks.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  return chunks;
}
