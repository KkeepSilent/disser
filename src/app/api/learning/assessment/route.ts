import { NextRequest } from "next/server";
import { assessmentQuestions } from "@/lib/assessment";
import { shuffle, type EditableQuestion } from "@/lib/learning";
import { requireUser, unauthorized } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    if (!user) return unauthorized();
    const kind = request.nextUrl.searchParams.get("kind");
    if (kind !== "pre" && kind !== "post") throw new HttpError(400, "Проверьте вид теста.");
    const { data, error } = await getSupabaseAdmin().rpc("get_learning_assessment", { p_user_id: user.id, p_kind: kind, p_questions: assessmentQuestions(kind) });
    if (error) throw new HttpError(error.code === "P0403" ? 403 : 400, error.message);
    const assessment = Array.isArray(data) ? data[0] : data;
    return json({ kind, completed: Boolean(assessment.completed_at), questions: assessment.completed_at ? [] : shuffle((assessment.questions as EditableQuestion[]).map(({ id, prompt, options }) => ({ id, prompt, options: shuffle(options) }))), score: assessment.result?.score, total: assessment.result?.total });
  } catch (error) { return staffError(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await request.json();
    if (!["pre", "post"].includes(body?.kind) || !Array.isArray(body.answers) || body.answers.length !== 6) throw new HttpError(400, "Ответьте на все вопросы.");
    const { data, error } = await getSupabaseAdmin().rpc("submit_learning_assessment", { p_user_id: user.id, p_kind: body.kind, p_answers: body.answers });
    if (error) throw new HttpError(error.code === "P0403" ? 403 : error.code === "P0002" ? 404 : 400, error.message);
    return json({ score: data.score, total: data.total });
  } catch (error) { return staffError(error); }
}
