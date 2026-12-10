import { validateLesson, type EditableLesson, type LessonMaterial } from "./learning";

export type LessonLanguage = "ru" | "en";

function mapMaterial(material: LessonMaterial, map: (text: string) => string): LessonMaterial {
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

export async function translateLesson(value: unknown, source: LessonLanguage, translate: (texts: string[], source: LessonLanguage, target: LessonLanguage) => Promise<string[]>): Promise<EditableLesson> {
  const draft = prepareLessonTranslation(value, source);
  const target = source === "ru" ? "en" : "ru";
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
