"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { LessonVideoPlayer } from "./LessonVideo";
import { LessonDialog } from "./LessonDialog";
import { useLanguage } from "./LanguageProvider";
import type { Assignment } from "@/lib/classes";
import { shuffle } from "@/lib/learning";
import { staffRequest } from "@/lib/staff-request";

export function ClassAssignments({ initial }: { initial: Assignment[] }) {
  const { t } = useLanguage();
  const router = useRouter();
  const [lessons,setLessons] = useState(initial);
  const [selected,setSelected] = useState("");
  const [code,setCode] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [joined,setJoined] = useState(false);
  const lesson = lessons.find(l => l.id === selected);
  async function submit(data: object) {
    setBusy(true); setError("");
    try { setLessons(await staffRequest("/api/classes/assignments","POST",data)); router.refresh(); return true; }
    catch(e) { setError(e instanceof Error ? e.message : "Не удалось выполнить запрос."); return false; }
    finally { setBusy(false); }
  }
  return <section className="panel mb-5 rounded-lg p-5">
    <form className="flex flex-wrap items-end gap-3" onSubmit={async e => { e.preventDefault(); if(await submit({action:"join",code})) { setCode(""); setJoined(true); } }}>
      <label>{t("Код приглашения")}<input className="class-input" required maxLength={32} value={code} onChange={e => {setCode(e.target.value.trim());setJoined(false);}} /></label>
      <button className="class-button" disabled={busy}>{t("Вступить в класс")}</button>
      {joined && <span role="status">{t("Вы в классе")}</span>}
    </form>
    {!joined && code && <p className="mt-2 text-sm text-muted">{t("Преподаватель увидит ваш логин, сделки и результаты заданий только в этом классе.")}</p>}
    {lessons.length > 0 && <><h2 className="mb-2 mt-4 text-xl">{t("Назначенные уроки")}</h2><div className="grid gap-2 sm:grid-cols-2">{lessons.map(l =>
      <button className="notebook-sheet rounded-md p-3 text-left" key={l.id} disabled={busy} onClick={async () => { if (await submit({lesson:l.id, version:l.version, answers:null})) setSelected(l.id); }}>
        <small>{l.class_name}</small><strong className="block">{l.title}</strong>{l.score !== null && <span>{l.score}/{l.total}</span>}
      </button>)}</div></>}
    {!lesson && error && <p role="alert">{t(error)}</p>}
    {lesson && <LessonDialog title={lesson.title} onClose={() => setSelected("")}>
      {lesson.video && <LessonVideoPlayer key={lesson.id + lesson.version} video={lesson.video} scope="class" lessonId={lesson.id} title={lesson.title} />}
      <p className="whitespace-pre-wrap">{lesson.material}</p>
      <AssignedQuiz key={lesson.id + lesson.version} lesson={lesson} busy={busy} onSubmit={submit} />
      {error && <p role="alert">{t(error)}</p>}
    </LessonDialog>}
  </section>;
}
function AssignedQuiz({ lesson,busy,onSubmit }: { lesson: Assignment; busy: boolean; onSubmit:(data:object)=>Promise<boolean> }) {
  const { t } = useLanguage();
  const [order] = useState(() => lesson.questions.map(q => shuffle(q.options.map((_,i)=>i))));
  const [answers,setAnswers] = useState<Record<number,number>>({});
  if (lesson.score !== null) return <p role="status" className="mt-4 rounded-md bg-paper p-3 font-semibold">
    {t("Результат теста")}: {lesson.score}/{lesson.total} · {t("Тест уже сдан.")}
  </p>;
  return <form className="space-y-4" onSubmit={e=>{ e.preventDefault(); void onSubmit({ lesson:lesson.id,version:lesson.version,answers:lesson.questions.map((_,i)=>answers[i]) }); }}>
    <p className="text-sm text-muted">{t("На эту версию теста даётся одна попытка.")}</p>
    {lesson.questions.map((q,i)=><fieldset key={i}><legend className="font-semibold">{q.prompt}</legend><div className="grid gap-2 sm:grid-cols-2">
      {order[i].map(index=><label key={index}><input required type="radio" name={String(i)} checked={answers[i]===index}
        onChange={()=>setAnswers({...answers,[i]:index})} /> {q.options[index]}</label>)}</div></fieldset>)}
    <button className="class-button" disabled={busy}>{t("Проверить ответы")}</button>
  </form>;
}
