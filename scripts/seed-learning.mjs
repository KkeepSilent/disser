import fs from "node:fs";
import { database, loadTs } from "./learning-tools.mjs";

const { lessons } = loadTs("src/data/lessons.ts");
const { lessonMaterials } = loadTs("src/data/lesson-materials.ts");
const { translate } = loadTs("src/lib/translations.ts");
const { quizSeed } = loadTs("src/data/quiz-seed.ts");
const { validateLesson } = loadTs("src/lib/learning.ts");
const rows = lessons.map((lesson, position) => {
  const content = {};
  for (const language of ["ru", "en"]) {
    const material = { ...lessonMaterials[lesson.slug][language] };
    delete material.question;
    delete material.answer;
    content[language] = { ...material, title: translate(lesson.title, language), description: translate(lesson.description, language) };
  }
  const quiz = quizSeed[lesson.slug].map((q, index) => ({ id: `${lesson.slug}-${index + 1}`, prompt: q.prompt,
    options: q.options.map((text, option) => ({ id: `option-${option + 1}`, text })), correct_option_id: "option-1", explanation: q.explanation }));
  return validateLesson({ slug: lesson.slug, position, duration_minutes: Number.parseInt(lesson.duration), published: true, content, quiz });
});
const quote = value => `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
fs.writeFileSync("supabase/seed-learning.sql", rows.map(row => `insert into public.course_lessons(slug,position,duration_minutes,published,content,quiz) values('${row.slug}',${row.position},${row.duration_minutes},true,${quote(row.content)},${quote(row.quiz)}) on conflict(slug) do nothing;`).join("\n") + "\n");
const { error } = await database().from("course_lessons").upsert(rows, { onConflict: "slug", ignoreDuplicates: true });
if (error) throw Error(error.message);
console.log("Four initial bilingual lessons and twelve quiz questions are seeded. Existing lessons were preserved.");
