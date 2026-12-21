"use client";
import { useEffect, useState } from "react";
import { staffRequest } from "@/lib/staff-request";
import { useLanguage } from "./LanguageProvider";

type Organization = { id: string; name: string; seats: number; used: number; teachers: string[] };
export function OrganizationSeats() {
  const { t } = useLanguage();
  const [list,setList] = useState<Organization[]>([]);
  const [name,setName] = useState("");
  const [seats,setSeats] = useState("0");
  const [teacher,setTeacher] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const url = "/api/staff/organizations";
  useEffect(() => { staffRequest(url).then(setList).catch(e=>setError(e.message)); },[]);
  async function save(e:React.FormEvent) {
    e.preventDefault(); setBusy(true);setError("");
    try { await staffRequest(url,"POST",{name,seats:Number(seats),teacher});setList(await staffRequest(url));setTeacher(""); }
    catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  return <section className="panel space-y-4 rounded-lg p-5"><h2 className="text-xl">{t("Организации")}</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={save}>
      <label>{t("Организация")}<input className="class-input" required maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label>{t("Оплаченные места")}<input className="class-input" type="number" min={0} max={100000} required value={seats} onChange={e=>setSeats(e.target.value)}/></label>
      <label>{t("Добавить преподавателя по логину")}<input className="class-input" maxLength={64} value={teacher} onChange={e=>setTeacher(e.target.value)}/></label>
      <button className="class-button" disabled={busy}>{t("Сохранить")}</button></form>
    {error && <p role="alert">{t(error)}</p>}
    <ul className="divide-y">{list.map(o=><li className="py-2" key={o.id}><button className="font-semibold underline" onClick={()=>{setName(o.name);setSeats(String(o.seats));setTeacher("");}}>{o.name}</button> · {t("Занято мест")}: {o.used}/{o.seats}<p>{o.teachers.join(", ")}</p></li>)}</ul>
  </section>;
}
