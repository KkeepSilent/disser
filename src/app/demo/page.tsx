import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { withKazakhFallback } from "@/lib/course-kazakh";
import { publicLesson, type EditableLesson } from "@/lib/learning";
import { DemoExperience } from "@/components/DemoExperience";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/demo", "Открытый учебный фрагмент");
export default async function Demo() {
  const { data, error } = await getSupabaseAdmin().from("course_lessons").select("*").eq("published", true).order("position").order("slug").limit(1).maybeSingle();
  if (error) throw error;
  if (!data) return <main className="p-8">Демонстрационный урок скоро появится.</main>;
  const lesson = publicLesson(data as EditableLesson);
  delete lesson.video;
  lesson.quiz = lesson.quiz.slice(0, 1);
  return <DemoExperience lesson={withKazakhFallback(lesson)} answerId={data.quiz[0].correct_option_id} />;
}
