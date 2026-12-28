"use client";
import { LessonVideoField, finishVideo, initialVideo } from "./LessonVideo";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { staffRequest } from "@/lib/staff-request";
import type { EditableLesson, EditableQuestion, LessonMaterial } from "@/lib/learning";

const emptyMaterial = (): LessonMaterial => ({ title: "", description: "", goal: "", sections: [{ title: "", paragraphs: [""] }], example: "", exercise: [""] });
const emptyQuestion = (): EditableQuestion => {
  const options = [0, 1, 2, 3].map(() => ({ id: crypto.randomUUID(), text: { ru: "", en: "" } }));
  return { id: crypto.randomUUID(), prompt: { ru: "", en: "" }, options, correct_option_id: options[0].id, explanation: { ru: "", en: "" } };
};

export function LessonEditor({ lesson, onCancel, onSaved }: { lesson?: EditableLesson; onCancel: () => void; onSaved: () => void }) {
  const { t } = useLanguage();
  const [language, setLanguage] = useState<"ru" | "en" | "kk">("ru");
  const [draft, setDraft] = useState<EditableLesson>(() => lesson ? structuredClone(lesson) : ({ id: "", slug: "", position: 0, duration_minutes: 10, published: false, version: 1, content: { ru: emptyMaterial(), en: emptyMaterial() }, quiz: [emptyQuestion()] }));
  const [videoDraft, setVideoDraft] = useState(() => initialVideo(lesson?.video));
  const [pending, setPending] = useState(false);
  const [autoTranslate, setAutoTranslate] = useState(!lesson);
  const [sourceLanguage, setSourceLanguage] = useState<"ru" | "en">("ru");
  const [translating, setTranslating] = useState(false);
  const [translatedSource, setTranslatedSource] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const material = draft.content[language] ?? draft.content.ru;
  const kazakhMissing = language === "kk" && !draft.content.kk;
  function changeMaterial(patch: Partial<LessonMaterial>) { setDraft(current => ({ ...current, content: { ...current.content, [language]: { ...(current.content[language] ?? emptyMaterial()), ...patch } } })); }
  function changeQuestion(index: number, patch: Partial<EditableQuestion>) { setDraft(current => ({ ...current, quiz: current.quiz.map((q, i) => i === index ? { ...q, ...patch } : q) })); }
  function cleanDraft() {
    const clean = structuredClone(draft);
    for (const language of (clean.content.kk ? ["ru", "en", "kk"] : ["ru", "en"]) as ("ru" | "en" | "kk")[]) {
      if (!clean.content[language]) continue;
      clean.content[language]!.exercise = clean.content[language]!.exercise.map(s => s.trim()).filter(Boolean);
      clean.content[language]!.sections.forEach(s => { s.paragraphs = s.paragraphs.map(p => p.trim()).filter(Boolean); if (s.points) s.points = s.points.map(p => p.trim()).filter(Boolean); });
    }
    return clean;
  }
  function sourceFingerprint(value: EditableLesson) {
    return JSON.stringify([sourceLanguage, value.content[sourceLanguage], value.quiz.map(q => [q.id, q.prompt[sourceLanguage], q.explanation[sourceLanguage], q.options.map(o => [o.id, o.text[sourceLanguage]])])]);
  }
  async function translateDraft(clean: EditableLesson) {
    setTranslating(true); setNotice("");
    try {
      const { lesson: translated } = await staffRequest("/api/staff/lessons/translate", "POST", { source: sourceLanguage, lesson: clean });
      setDraft(translated); setTranslatedSource(sourceFingerprint(translated));
      return translated as EditableLesson;
    } finally { setTranslating(false); }
  }
  // Казахская версия необязательна: без неё посетители видят русский текст урока.
  function addEmptyKazakh() {
    setDraft(current => ({ ...current, content: { ...current.content, kk: emptyMaterial() } }));
  }
  function removeKazakh() {
    setDraft(current => {
      const next = structuredClone(current);
      delete next.content.kk;
      next.quiz.forEach(q => { delete q.prompt.kk; delete q.explanation.kk; q.options.forEach(o => { delete o.text.kk; }); });
      return next;
    });
    setLanguage("ru");
  }
  async function translateToKazakh() {
    if (pending) return;
    setPending(true); setError(""); setTranslating(true); setNotice("");
    try {
      const { lesson: translated } = await staffRequest("/api/staff/lessons/translate", "POST", { source: sourceLanguage, target: "kk", lesson: cleanDraft() });
      setDraft(translated); setLanguage("kk");
      setNotice("Казахский перевод готов. Проверьте текст и сохраните урок.");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось перевести урок."); }
    finally { setTranslating(false); setPending(false); }
  }
  async function previewTranslation() {
    if (pending) return;
    setPending(true); setError("");
    try {
      await translateDraft(cleanDraft());
      setLanguage(sourceLanguage === "ru" ? "en" : "ru");
      setNotice("Перевод готов. Проверьте текст и сохраните урок.");
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось перевести урок."); }
    finally { setPending(false); }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (pending) return;
    setPending(true); setError("");
    try {
      let clean = cleanDraft();
      if (autoTranslate && translatedSource !== sourceFingerprint(clean)) clean = await translateDraft(clean);
      const video = await finishVideo(videoDraft, "course", lesson?.id);
      setVideoDraft(initialVideo(video));
      await staffRequest(lesson ? `/api/staff/lessons/${lesson.id}` : "/api/staff/lessons", lesson ? "PUT" : "POST", { ...clean, video });
      onSaved();
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось сохранить урок."); }
    finally { setPending(false); }
  }
  return <section className="panel rounded-lg p-4 sm:p-5">
    <h2 className="mb-4 text-xl font-bold">{t(lesson ? "Редактировать урок" : "Новый урок")}</h2>
    <form onSubmit={save} noValidate={autoTranslate}>
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <div className="grid gap-3 sm:grid-cols-3"><Field label="Код урока" value={draft.slug} onChange={slug => setDraft({ ...draft, slug })} /><label className="text-sm font-medium">{t("Порядок")}<input type="number" min={0} max={10000} required value={draft.position} onChange={e => setDraft({ ...draft, position: Number(e.target.value) })} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label><label className="text-sm font-medium">{t("Длительность, мин")}<input type="number" min={1} max={240} required value={draft.duration_minutes} onChange={e => setDraft({ ...draft, duration_minutes: Number(e.target.value) })} className="mt-1 h-11 w-full rounded-md border border-ink/20 px-3" /></label></div>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={draft.published} onChange={e => setDraft({ ...draft, published: e.target.checked })} />{t("Опубликовать для посетителей")}</label>
        <LessonVideoField draft={videoDraft} onChange={setVideoDraft} existing={Boolean(lesson)} />
        <div className="flex gap-2" role="group" aria-label={t("Язык материала")}>{(["ru", "en", "kk"] as const).map(value => <button type="button" key={value} aria-pressed={language === value} onClick={() => setLanguage(value)} className={`min-h-11 rounded-md border px-4 font-medium ${language === value ? "border-steel bg-steel text-white" : "border-ink/20 bg-white"}`}>{value === "ru" ? "Русский" : value === "kk" ? "Қазақша" : "English"}</button>)}</div>
        {language === "kk" && <div className="space-y-3 rounded-md border border-steel/30 p-4">
          <p className="text-sm text-muted">{t(kazakhMissing ? "Казахской версии пока нет: посетители с казахским интерфейсом видят русский текст урока." : "Казахская версия необязательна, но если она есть, заполните её полностью, включая тест.")}</p>
          <div className="flex flex-wrap gap-3">{kazakhMissing && <button type="button" onClick={addEmptyKazakh} className="min-h-11 rounded-md border border-ink/20 px-4 font-medium">{t("Заполнить вручную")}</button>}<button type="button" onClick={() => void translateToKazakh()} className="min-h-11 rounded-md border border-accent/30 px-4 font-medium text-accent">{t("Перевести на казахский")}</button>{!kazakhMissing && <button type="button" onClick={removeKazakh} className="min-h-11 text-sm text-coral-deep underline">{t("Удалить казахскую версию")}</button>}</div>
        </div>}
        <div className="space-y-3 rounded-md bg-paper p-4">
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input type="checkbox" checked={autoTranslate} onChange={e => setAutoTranslate(e.target.checked)} />{t("Автоматически переводить урок и тест при сохранении")}</label>
          <div className="flex flex-wrap items-end gap-3"><label className="text-sm font-medium">{t("Язык оригинала")}<select value={sourceLanguage} onChange={e => { const source = e.target.value as "ru" | "en"; setSourceLanguage(source); setLanguage(source); setNotice(""); }} className="mt-1 block min-h-11 rounded-md border border-ink/20 bg-white px-3"><option value="ru">Русский</option><option value="en">English</option></select></label><button type="button" onClick={() => void previewTranslation()} className="min-h-11 rounded-md border border-accent/30 px-4 font-medium text-accent">{t("Перевести и проверить")}</button></div>
          <p className="text-sm text-muted">{t(autoTranslate ? "Заполните оригинал. Вторая версия, вопросы, варианты и объяснения переведутся автоматически. Существующий перевод будет заменён." : "Заполните обе языковые версии перед сохранением.")}</p>
          <p className="text-xs text-muted">{t("Текст отправляется сервису машинного перевода. Проверьте термины и числа перед публикацией.")}</p>
        </div>
        {notice && <p role="status" className="text-sm text-steel">{t(notice)}</p>}
        {!kazakhMissing && <>
        <div className="grid gap-4 md:grid-cols-2"><Field label="Заголовок" value={material.title} onChange={title => changeMaterial({ title })} /><Field label="Краткое описание" value={material.description} onChange={description => changeMaterial({ description })} /></div>
        <Field label="Цель урока" value={material.goal} multiline onChange={goal => changeMaterial({ goal })} />
        <h3 className="font-bold">{t("Разделы лекции")}</h3>
        {material.sections.map((section, index) => <div key={index} className="space-y-3 rounded-md border border-ink/15 p-4">
          <Field label="Название раздела" value={section.title} onChange={title => changeMaterial({ sections: material.sections.map((s, i) => i === index ? { ...s, title } : s) })} />
          <Field label="Текст раздела" multiline value={section.paragraphs.join("\n\n")} onChange={value => changeMaterial({ sections: material.sections.map((s, i) => i === index ? { ...s, paragraphs: value.split(/\n\s*\n/) } : s) })} />
          <p className="text-xs text-muted">{t("Абзацы разделяйте пустой строкой.")}</p>
          <Field label="Ключевые пункты, по одному в строке" multiline required={false} value={section.points?.join("\n") ?? ""} onChange={value => changeMaterial({ sections: material.sections.map((s, i) => i === index ? { ...s, points: value.split("\n") } : s) })} />
          <button type="button" disabled={material.sections.length <= 1} className="min-h-11 text-sm text-coral-deep underline disabled:opacity-40" onClick={() => changeMaterial({ sections: material.sections.filter((_, i) => i !== index) })}>{t("Удалить раздел")}</button>
        </div>)}
        <button type="button" disabled={material.sections.length >= 20} className="min-h-11 rounded-md border border-ink/20 px-4" onClick={() => changeMaterial({ sections: [...material.sections, { title: "", paragraphs: [""] }] })}>{t("Добавить раздел")}</button>
        <Field label="Учебный пример" multiline value={material.example} onChange={example => changeMaterial({ example })} />
        <Field label="Практика, по одному шагу в строке" multiline value={material.exercise.join("\n")} onChange={value => changeMaterial({ exercise: value.split("\n") })} />
        <h3 className="font-bold">{t("Источники и дополнительное чтение")}</h3>
        {material.sources?.map((source, index) => <div key={index} className="grid gap-3 rounded-md border border-ink/15 p-3 sm:grid-cols-2"><Field label="Название источника" value={source.title} onChange={title => changeMaterial({ sources: material.sources?.map((s, i) => i === index ? { ...s, title } : s) })} /><Field label="HTTPS-ссылка" value={source.href} onChange={href => changeMaterial({ sources: material.sources?.map((s, i) => i === index ? { ...s, href } : s) })} /><button type="button" className="min-h-11 text-coral-deep underline" onClick={() => changeMaterial({ sources: material.sources?.filter((_, i) => i !== index) })}>{t("Удалить источник")}</button></div>)}
        <button type="button" className="min-h-11 rounded-md border border-ink/20 px-4" onClick={() => changeMaterial({ sources: [...(material.sources ?? []), { title: "", href: "https://" }] })}>{t("Добавить источник")}</button>
        <h3 className="border-t border-ink/15 pt-5 text-lg font-bold">{t("Тест к модулю")}</h3>
        <p className="text-sm text-muted">{t("В каждом вопросе четыре варианта. Отметьте один правильный; порядок перемешивается у посетителя.")}</p>
        {draft.quiz.map((question, index) => <section key={question.id} className="space-y-3 rounded-md border border-ink/20 p-4">
          <h4 className="font-bold">{t("Вопрос")} {index + 1}</h4>
          <Field label="Текст вопроса" multiline value={question.prompt[language] ?? ""} onChange={value => changeQuestion(index, { prompt: { ...question.prompt, [language]: value } })} />
          <div className="grid gap-3 md:grid-cols-2">{question.options.map((option, optionIndex) => <div key={option.id} className="rounded-md border border-ink/15 p-3"><Field label={`${t("Вариант")} ${optionIndex + 1}`} value={option.text[language] ?? ""} onChange={value => changeQuestion(index, { options: question.options.map(o => o.id === option.id ? { ...o, text: { ...o.text, [language]: value } } : o) })} /><label className="mt-2 flex min-h-11 items-center gap-2 text-sm"><input type="radio" name={`correct-${question.id}`} checked={question.correct_option_id === option.id} onChange={() => changeQuestion(index, { correct_option_id: option.id })} />{t("Правильный ответ")}</label></div>)}</div>
          <Field label="Объяснение ответа" multiline value={question.explanation[language] ?? ""} onChange={value => changeQuestion(index, { explanation: { ...question.explanation, [language]: value } })} />
          <button type="button" disabled={draft.quiz.length <= 1} className="min-h-11 text-coral-deep underline disabled:opacity-40" onClick={() => setDraft({ ...draft, quiz: draft.quiz.filter((_, i) => i !== index) })}>{t("Удалить вопрос")}</button>
        </section>)}
        <button type="button" disabled={draft.quiz.length >= 20} className="min-h-11 rounded-md border border-ink/20 px-4" onClick={() => setDraft({ ...draft, quiz: [...draft.quiz, emptyQuestion()] })}>{t("Добавить вопрос")}</button>
        </>}
        {error && <p role="alert" className="text-coral-deep">{t(error)}</p>}
        <div className="flex flex-wrap gap-3"><button className="min-h-11 rounded-md bg-accent px-5 font-semibold text-white">{t(translating ? "Переводим…" : pending ? "Сохраняем…" : "Сохранить урок")}</button><button type="button" onClick={onCancel} className="min-h-11 rounded-md border border-ink/20 px-5">{t("Отмена")}</button></div>
      </fieldset>
    </form>
  </section>;
}

function Field({ label, value, onChange, multiline = false, required = true }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; required?: boolean }) {
  const { t } = useLanguage();
  const className = "mt-1 w-full rounded-md border border-ink/20 bg-white px-3 py-2 text-ink";
  return <label className="block text-sm font-medium">{t(label)}{multiline ? <textarea required={required} maxLength={60000} rows={4} className={className} value={value} onChange={e => onChange(e.target.value)} /> : <input required={required} maxLength={12000} className={`${className} min-h-11`} value={value} onChange={e => onChange(e.target.value)} />}</label>;
}
