import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { learnerHash } from "@/lib/server/course";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request);
    const { id } = await context.params;
    const body = await request.json();
    if (!body || !Number.isInteger(body.version) || !Array.isArray(body.answers) || body.answers.length > 20
      || body.answers.some((a: { question_id?: unknown; option_id?: unknown }) => !a || typeof a.question_id !== "string" || typeof a.option_id !== "string")) throw new HttpError(400, "Проверьте ответы на вопросы.");
    const { data, error } = await getSupabaseAdmin().rpc("submit_course_quiz", { p_learner_hash: await learnerHash(request, true), p_lesson_id: id, p_version: body.version, p_answers: body.answers });
    if (error) throw new HttpError(["40001", "P0409"].includes(error.code) ? 409 : error.code === "P0002" ? 404 : 400, error.message);
    return json(data);
  } catch (error) { return staffError(error); }
}
