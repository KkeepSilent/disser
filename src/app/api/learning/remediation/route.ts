import { requireUser, unauthorized } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await requireUser();
    if (!user) return unauthorized();
    const body = await request.json();
    if (typeof body?.id !== "string" || !/^[a-f0-9-]{36}$/i.test(body.id) || !Array.isArray(body.answers) || body.answers.length > 3) throw new HttpError(400, "Проверьте ответы на вопросы.");
    const { data, error } = await getSupabaseAdmin().rpc("submit_course_remediation", { p_user_id: user.id, p_id: body.id, p_answers: body.answers });
    if (error) throw new HttpError(error.code === "P0002" ? 404 : 400, error.message);
    return json(data);
  } catch (error) { return staffError(error); }
}
