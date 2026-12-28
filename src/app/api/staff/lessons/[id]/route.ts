import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, requireStaffRoles, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { validateLessonVideo } from "@/lib/server/lesson-video";
import { validateLesson } from "@/lib/learning";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request);
    const staff = await requireStaffRoles(["admin", "moderator"]);
    const { id } = await context.params;
    const body = await request.json();
    if (!Number.isInteger(body?.version) || body.version < 1) throw new HttpError(400, "Обновите редактор урока.");
    let value;
    try { value = validateLesson(body); } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Некорректный урок."); }
    const video = body.video === undefined ? undefined : await validateLessonVideo(body.video, "course", id);
    const { data, error } = await getSupabaseAdmin().from("course_lessons").update({ ...value, ...(video !== undefined ? { video } : {}), version: body.version + 1, updated_by: staff.id, updated_at: new Date().toISOString() }).eq("id", id).eq("version", body.version).select("id,version").maybeSingle();
    if (error?.code === "23505") throw new HttpError(409, "Код урока уже занят.");
    if (error) throw error;
    if (!data) throw new HttpError(409, "Урок изменился. Обновите страницу.");
    return json({ lesson: data });
  } catch (error) { return staffError(error); }
}
