import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { learnerHash, assertCourseAccess } from "@/lib/server/course";
import { requireUser, unauthorized } from "@/lib/server/auth";
import { createRemediation } from "@/lib/server/remediation";
import { localizeCourseText } from "@/lib/course-kazakh";
import type { LocalizedText } from "@/lib/learning";
import { captureServerError } from "@/lib/sentry";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    sameOrigin(request);
    const user = await requireUser();
    if (!user) return unauthorized();
    const { id } = await context.params;
    await assertCourseAccess(user.id, id);
    const body = await request.json();
    if (!body || !Number.isInteger(body.version) || !Array.isArray(body.answers) || body.answers.length > 20
      || body.answers.some((a: { question_id?: unknown; option_id?: unknown }) => !a || typeof a.question_id !== "string" || typeof a.option_id !== "string")) throw new HttpError(400, "Проверьте ответы на вопросы.");
    const hash = (await learnerHash(request, true, user.id))!;
    const { data, error } = await getSupabaseAdmin().rpc("submit_course_quiz", { p_learner_hash: hash, p_lesson_id: id, p_version: body.version, p_answers: body.answers });
    if (error) throw new HttpError(["40001", "P0409"].includes(error.code) ? 409 : error.code === "P0002" ? 404 : 400, error.message);
    const remediation = await createRemediation(user.id, hash, id, body.version, data.feedback).catch(async error => { await captureServerError(error, "remediation"); return null; });
    const feedback = data.feedback.map((item: { explanation: LocalizedText }) => ({
      ...item, explanation: localizeCourseText(item.explanation)
    }));
    return json({ ...data, feedback, remediation });
  } catch (error) { return staffError(error); }
}
