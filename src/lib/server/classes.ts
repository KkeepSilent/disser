import "server-only";
import { requireUser } from "./auth";
import { HttpError } from "./staff-auth";
import { getSupabaseAdmin } from "./supabase-admin";
import { tournamentRpc } from "./tournaments";
import type { ClassSummary, TradeNote } from "@/lib/classes";

export function classSummaries(student: string): Promise<ClassSummary[]> {
  return tournamentRpc("class_progress_summary", { p_student: student });
}

export async function studentTradeNotes(id: string) {
  const { data,error } = await getSupabaseAdmin().from("class_trade_notes").select("trade_id,note,trades!inner(asset_symbol,side,created_at)")
    .eq("student_id",id).eq("trades.user_id",id).order("trade_id");
  if (error) throw error;
  return data as unknown as TradeNote[];
}

export const personalAccount = (username: string) => username !== (process.env.DEMO_USERNAME?.trim().toLowerCase() || "edu");
export async function classUser() {
  const user = await requireUser();
  if (!user) throw new HttpError(401, "Требуется вход в систему.");
  if (!personalAccount(user.username)) throw new HttpError(403, "Требуется личный аккаунт.");
  return user;
}
export async function teacherOrganizations(id: string) {
  const { data, error } = await getSupabaseAdmin().from("organization_teachers")
    .select("teaching_organizations!inner(id,name,seats)").eq("teacher_id", id);
  if (error) throw error;
  return data.map(r => r.teaching_organizations as unknown as { id: string; name: string; seats: number });
}
export async function teacherAccess() {
  const user = await classUser();
  const organizations = await teacherOrganizations(user.id);
  if (!organizations.length) throw new HttpError(403, "Нет доступа к классу.");
  return { user, organizations };
}
export function invalid(): never { throw new HttpError(400,"Проверьте введённые данные."); }
export function uuid(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) invalid();
  return value;
}
export function field(value: unknown, max: number, optional = false) {
  if (typeof value !== "string" || value.trim().length > max || (!optional && !value.trim())) invalid();
  return value.trim();
}
export function integer(value: unknown, min: number, max: number) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) invalid();
  return value;
}
export function object(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value as Record<string,unknown>;
}
export function questions(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 20) invalid();
  return value.map(item=>{
    const q=object(item);
    if (!Array.isArray(q.options) || q.options.length !== 4) invalid();
    const options=q.options.map(v=>field(v,500));
    if(new Set(options).size!==4) invalid();
    return {prompt:field(q.prompt,1000),options,correct:integer(q.correct,0,3)};
  });
}
