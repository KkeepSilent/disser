import "server-only";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { remediationQuestions, publicRemediation } from "@/lib/remediation";
import type { LocalizedText } from "@/lib/learning";

export async function createRemediation(userId: string, hash: string, lessonId: string, version: number, feedback: { correct: boolean; explanation: LocalizedText }[]) {
  const wrong = feedback.find(item => !item.correct);
  if (!wrong) return null;
  const db = getSupabaseAdmin();
  const lesson = await db.from("course_lessons").select("slug").eq("id", lessonId).eq("version", version).single();
  if (lesson.error) throw lesson.error;
  const attempts = await db.from("course_attempts").select("score,total").eq("learner_hash", hash).eq("lesson_id", lessonId).eq("lesson_version", version).order("created_at", { ascending: false }).limit(50);
  if (attempts.error) throw attempts.error;
  const round = Math.max(1, attempts.data.filter(item => item.score < item.total).length);
  const topic = ["orders", "trend", "discipline"].includes(lesson.data.slug) ? lesson.data.slug : "risk";
  const { data, error } = await db.from("course_remediation").insert({ user_id: userId, lesson_id: lessonId, lesson_version: version, topic, mistake_round: round, review: wrong.explanation, tasks: remediationQuestions(topic, round) }).select("id,lesson_id,topic,mistake_round,review,tasks").single();
  if (error) throw error;
  return publicRemediation(data);
}
