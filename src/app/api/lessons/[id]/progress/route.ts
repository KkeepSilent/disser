import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { learnerHash, assertCourseAccess } from "@/lib/server/course";
import { requireUser, unauthorized } from "@/lib/server/auth";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request);
    const user = await requireUser();
    if (!user) return unauthorized();
    const { id } = await context.params;
    await assertCourseAccess(user.id, id);
    const db = getSupabaseAdmin();
    const { data: lesson, error } = await db.from("course_lessons").select("id,version").eq("id", id).eq("published", true).maybeSingle();
    if (error) throw error;
    if (!lesson) throw new HttpError(404, "Урок не найден.");
    const { error: saveError } = await db.from("course_progress").upsert({ learner_hash: await learnerHash(request, true, user.id), lesson_id: id, lesson_version: lesson.version }, { onConflict: "learner_hash,lesson_id", ignoreDuplicates: true });
    if (saveError) throw saveError;
    return json({ ok: true });
  } catch (error) { return staffError(error); }
}
