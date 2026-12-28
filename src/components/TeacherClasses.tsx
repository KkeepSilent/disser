"use client";
import { formatSpotUsd } from "@/lib/format";
import { useEffect, useState } from "react";
import { staffRequest } from "@/lib/staff-request";
import type { ClassReport, ClassTrade, PrivateLesson, TeacherQuestion } from "@/lib/classes";
import { useLanguage } from "./LanguageProvider";
import { LessonVideoField, finishVideo, initialVideo } from "./LessonVideo";
import { LessonDialog } from "./LessonDialog";

const api = "/api/classes/manage";
function useClassData<T>(path: string, revision: number) {
  const [data,setData] = useState<T>();
  const [error,setError] = useState("");
  useEffect(() => {
    let active = true;
    setError(""); setData(undefined);
    staffRequest(path).then(result => { if(active) setData(result); }).catch(e => { if(active) setError(e.message); });
    return () => {active=false;};
  },[path,revision]);
  return { data,error };
}
export function TeacherClasses({ organizations }: { organizations: {id:string;name:string}[] }) {
  const { t } = useLanguage();
  const [revision,refresh] = useState(0);
  const [organization,setOrg] = useState(organizations[0].id);
  const [name,setName] = useState("");
  const [room,setRoom] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const list = useClassData<{rooms:{id:string;name:string;organization_id:string}[]}>(api,revision);
  async function create(e:React.FormEvent) {
    e.preventDefault(); setBusy(true);setError("");
    try {const created=await staffRequest(api,"POST",{action:"create",organization,name});setRoom(created.id);setName("");refresh(i=>i+1);}
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="panel space-y-5 rounded-lg p-5"><h2 className="text-2xl">{t("Учебный класс")}</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={create}><label>{t("Организация")}<select className="class-input" value={organization} onChange={e=>{setOrg(e.target.value);setRoom("");}}>{organizations.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
      <label>{t("Название класса")}<input className="class-input" required maxLength={120} value={name} onChange={e=>setName(e.target.value)} /></label>
      <button className="class-button" disabled={busy}>{t("Создать класс")}</button></form>
    {(error || list.error) && <p role="alert">{t(error || list.error)}</p>}
    <nav className="flex flex-wrap gap-2">{list.data?.rooms.filter(r=>r.organization_id===organization).map(r=><button key={r.id} aria-pressed={room===r.id} className="rounded border px-3 py-2 aria-pressed:bg-paper" onClick={()=>setRoom(r.id)}>{r.name}</button>)}</nav>
    {room && <Room key={room} id={room}/>}
  </section>;
}
function Room({id}:{id:string}) {
  const { t } = useLanguage();
  const [revision,refresh] = useState(0);
  const { data,error } = useClassData<ClassReport>(api+"?room="+id,revision);
  const [editor,setEditor] = useState<PrivateLesson|"new"|null>(null);
  const [selected,setSelected] = useState("");
  const [failure,setFailure] = useState("");
  if (!data) return <p role="status">{t(error || "Загрузка…")}</p>;
  const results=data.students.flatMap(s=>s.results);
  return <div className="space-y-5"><h3 className="text-xl">{data.name}</h3>
    <label className="block max-w-sm">{t("Код приглашения")}<input readOnly className="class-input font-mono" value={data.invite_code} onFocus={e=>e.target.select()} /></label>
    <p>{t("Студенты")}: {data.students.length} · {t("Прочитано уроков")}: {results.filter(r=>r.read).length}/{results.length} · {t("Проверено тестов")}: {results.filter(r=>r.score!==null).length}</p>
    <button className="class-button" onClick={()=>setEditor("new")}>{t("Добавить урок")}</button>
    <ul className="divide-y">{data.lessons.map(l=><li className="flex items-center justify-between gap-2 py-2" key={l.id}><span>{l.title} · {t(l.published?"Опубликован":"Черновик")}</span><button className="underline" onClick={()=>setEditor(l)}>{t("Редактировать")}</button></li>)}</ul>
    {editor && <ClassLessonEditor room={id} lesson={editor==="new"?undefined:editor} close={()=>setEditor(null)} saved={()=>{setEditor(null);refresh(n=>n+1);}}/>}
    <h3 className="text-xl">{t("Студенты")}</h3>{failure && <p role="alert">{t(failure)}</p>}
    {data.students.map(s=><article key={s.id} className="rounded-md bg-paper p-3"><strong>{s.username}</strong>
      <ul>{s.results.map((r,i)=><li className="text-sm" key={i}>{r.title} · {t(r.read?"Прочитано":"Назначено")} · {r.score===null?"—":r.score+"/"+r.total}</li>)}</ul>
      <div className="mt-2 flex gap-4"><button className="underline" onClick={()=>setSelected(selected===s.id?"":s.id)}>{t("Сделки")}</button>
      <button className="underline" onClick={async()=>{if(!window.confirm(t("Исключить из класса?")+" "+s.username))return;try{await staffRequest(api,"POST",{action:"remove",room:id,student:s.id});refresh(n=>n+1);}catch(e){setFailure((e as Error).message);}}}>{t("Исключить")}</button></div>
      {selected===s.id && <StudentTrades room={id} student={s.id}/>}</article>)}
  </div>;
}
function StudentTrades({room,student}:{room:string;student:string}) {
  const { t,language } = useLanguage();
  const [page,setPage]=useState(1);
  const [savedId,setSavedId]=useState("");
  const {data,error}=useClassData<ClassTrade[]>(api+"?"+new URLSearchParams({room,student,page:String(page)}),0);
  const [failure,setFailure]=useState("");
  const [busy,setBusy]=useState(false);
  return <div className="mt-3 space-y-3">{(error||failure) && <p role="alert">{t(error||failure)}</p>}{data?.map(trade=>
    <form key={trade.id} className="rounded-md bg-white p-3" onSubmit={async e=>{
      e.preventDefault();const note=new FormData(e.currentTarget).get("note");setBusy(true);setFailure("");setSavedId("");
      try{await staffRequest(api,"POST",{action:"note",room,trade:trade.id,note});setSavedId(trade.id);}catch(e){setFailure((e as Error).message);}finally{setBusy(false);}
    }}><p>{new Date(trade.created_at).toLocaleString(language)} · {trade.side.toUpperCase()} {trade.quantity} {trade.asset_symbol} · {formatSpotUsd(Number(trade.entry_price),language)} → {trade.exit_price === null ? "—" : formatSpotUsd(Number(trade.exit_price),language)}</p>
      <label>{t("Заметка преподавателя")}<textarea className="class-input" name="note" disabled={busy} onChange={()=>setSavedId("")} maxLength={1000} required defaultValue={trade.note ?? ""}/></label>
      <button className="underline" disabled={busy}>{t("Сохранить")}</button>
      {savedId===trade.id && <p role="status" className="mt-2 font-semibold text-accent">{t("Заметка сохранена.")}</p>}
    </form>)}
    {!data && !error && <p role="status">{t("Загрузка…")}</p>}
    {data?.length===0 && <p>{t("Сделок пока нет")}</p>}
    <div className="flex gap-4"><button disabled={page===1} onClick={()=>setPage(n=>n-1)}>{t("Назад")}</button>{page}<button disabled={data?.length!==10} onClick={()=>setPage(n=>n+1)}>{t("Далее")}</button></div>
  </div>;
}
const newQuestion=():TeacherQuestion=>({prompt:"",options:["","","",""],correct:0});
function ClassLessonEditor({room,lesson,close,saved}:{room:string;lesson?:PrivateLesson;close:()=>void;saved:()=>void}) {
  const { t }=useLanguage();
  const [questions,setQuestions]=useState(lesson?.questions ?? [newQuestion()]);
  const [videoDraft,setVideoDraft]=useState(() => initialVideo(lesson?.video));
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  function change(index:number,fields:Partial<TeacherQuestion>){setQuestions(q=>q.map((item,i)=>index===i?{...item,...fields}:item));}
  return <LessonDialog title={t(lesson?"Редактировать":"Добавить урок")} onClose={close}><form className="space-y-3" onSubmit={async e=>{
    e.preventDefault();if(busy)return;const fields=new FormData(e.currentTarget);setBusy(true);setError("");
    try{const video = await finishVideo(videoDraft, "class", lesson?.id);setVideoDraft(initialVideo(video));await staffRequest(api,"POST",{action:"lesson",room,id:lesson?.id??null,version:lesson?.version??0,title:fields.get("title"),material:fields.get("material"),questions,published:fields.has("published"),video});saved();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }}>
    <label className="block">{t("Название")}<input className="class-input" name="title" defaultValue={lesson?.title} maxLength={160} required/></label>
    <label className="block">{t("Лекционный материал")}<textarea className="class-input" rows={8} name="material" defaultValue={lesson?.material} maxLength={40000} required/></label>
    <fieldset disabled={busy}><LessonVideoField draft={videoDraft} onChange={setVideoDraft} existing={Boolean(lesson)} /></fieldset>
    {questions.map((q,i)=><fieldset key={i} className="space-y-2 rounded-md bg-paper p-3"><legend>{t("Вопрос")} {i+1}</legend>
      <input className="class-input" aria-label={t("Вопрос")} value={q.prompt} required maxLength={1000} onChange={e=>change(i,{prompt:e.target.value})}/>
      {q.options.map((o,j)=><label key={j} className="flex items-center gap-2"><input type="radio" name={"correct"+i} aria-label={t("Правильный ответ")+" "+(j+1)} checked={q.correct===j} onChange={()=>change(i,{correct:j})}/>
        <input aria-label={t("Вариант ответа")+" "+(j+1)} className="class-input" value={o} required maxLength={500} onChange={e=>change(i,{options:q.options.map((s,k)=>k===j?e.target.value:s)})}/></label>)}
      {questions.length>1&&<button type="button" className="underline" onClick={()=>setQuestions(q=>q.filter((_,k)=>k!==i))}>{t("Удалить вопрос")}</button>}</fieldset>)}
    <button type="button" className="underline" disabled={questions.length>=20} onClick={()=>setQuestions(q=>[...q,newQuestion()])}>{t("Добавить вопрос")}</button>
    <label className="block"><input type="checkbox" name="published" defaultChecked={lesson?.published}/> {t("Опубликован")}</label>
    {error&&<p role="alert">{t(error)}</p>}<button className="class-button" disabled={busy}>{t("Сохранить")}</button>
  </form></LessonDialog>;
}
