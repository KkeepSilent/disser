import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { json, staffError } from "@/lib/server/staff-auth";
import { learnerHash } from "@/lib/server/course";
import { publicLesson, type EditableLesson, type CourseProgress } from "@/lib/learning";

export async function GET(request: Request) {
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.from("course_lessons").select("id,slug,position,duration_minutes,published,version,content,quiz").eq("published", true).order("position").order("slug");
    if (error) throw error;
    const hash = await learnerHash(request, true);
    let progress: CourseProgress[] = [];
    if (hash) {
      const result = await db.from("course_progress").select("lesson_id,read_at,score,total,passed,lesson_version").eq("learner_hash", hash);
      if (result.error) throw result.error;
      progress = result.data ?? [];
    }
    return json({ lessons: (data as EditableLesson[]).map(publicLesson), progress });
  } catch (error) { return staffError(error); }
}
