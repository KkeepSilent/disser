import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { json, staffError } from "@/lib/server/staff-auth";
import { learnerHash } from "@/lib/server/course";
import { withKazakhFallback } from "@/lib/course-kazakh";
import { publicLesson, type EditableLesson, type CourseProgress } from "@/lib/learning";
import { requireUser, unauthorized } from "@/lib/server/auth";
import { publicRemediation } from "@/lib/remediation";

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const db = getSupabaseAdmin();
    const { data, error } = await db.from("course_lessons").select("id,slug,position,duration_minutes,published,version,content,quiz,video").eq("published", true).order("position").order("slug");
    if (error) throw error;
    const hash = await learnerHash(request, true, user.id);
    let progress: CourseProgress[] = [];
    if (hash) {
      const result = await db.from("course_progress").select("lesson_id,read_at,score,total,passed,lesson_version,practice_completed_at").eq("learner_hash", hash);
      if (result.error) throw result.error;
      progress = result.data ?? [];
    }
    const assessments = await db.from("learning_assessments").select("kind,result,metrics,completed_at").eq("user_id", user.id);
    if (assessments.error) throw assessments.error;
    let available = assessments.data.some(item => item.kind === "pre" && item.completed_at);
    const lessons = (data as EditableLesson[]).map(lesson => {
      const saved = progress.find(item => item.lesson_id === lesson.id && item.lesson_version === lesson.version);
      const locked = !available;
      available = available && Boolean(saved?.passed && saved.practice_completed_at);
      const visible = publicLesson(lesson);
      if (locked) {
        visible.quiz = [];
        delete visible.video;
        for (const language of lesson.content.kk ? ["ru", "en", "kk"] as const : ["ru", "en"] as const) { const material = lesson.content[language]!; visible.content = { ...visible.content, [language]: { title: material.title, description: material.description, goal: "", sections: [], example: "", exercise: [] } }; }
      }
      return { ...withKazakhFallback(visible), locked, question_count: lesson.quiz.length };
    });
    const pending = await db.from("course_remediation").select("id,lesson_id,lesson_version,topic,mistake_round,review,tasks").eq("user_id", user.id).is("completed_at", null).order("created_at", { ascending: false }).limit(20);
    if (pending.error) throw pending.error;
    const seen = new Set<string>();
    const remediations = pending.data.filter(task => { if (seen.has(task.lesson_id) || !lessons.some(lesson => lesson.id === task.lesson_id && lesson.version === task.lesson_version && !lesson.locked) || progress.find(p => p.lesson_id === task.lesson_id && p.lesson_version === task.lesson_version)?.passed) return false; seen.add(task.lesson_id); return true; }).map(publicRemediation);
    return json({ lessons, progress, remediations, assessments: assessments.data.map(item => ({ kind: item.kind, score: item.result?.score ?? null, total: item.result?.total ?? null, metrics: item.metrics, completed_at: item.completed_at })) });
  } catch (error) { return staffError(error); }
}
