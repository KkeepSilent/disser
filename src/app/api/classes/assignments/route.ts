import { classUser, uuid, integer, invalid, object } from "@/lib/server/classes";
import { json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { tournamentRpc as rpc } from "@/lib/server/tournaments";
import { enforceRequestLimit } from "@/lib/server/rate-limit";

export async function GET() {
  try { const user = await classUser(); return json(await rpc("student_class_assignments", { p_student: user.id })); }
  catch (e) { return staffError(e); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const user = await classUser();
    const body = object(await request.json());
    if (body?.action === "join") {
      await enforceRequestLimit(request, "class-join", 10);
      if(typeof body.code!=="string" || !/^[0-9a-f]{32}$/.test(body.code.trim())) invalid();
      await rpc("join_teaching_class", { p_student: user.id, p_code: body.code.trim() });
    } else {
      if (body.answers!==null && (!Array.isArray(body.answers) || body.answers.length>20)) invalid();
      await rpc("submit_class_lesson", { p_student: user.id, p_lesson: uuid(body.lesson), p_version: integer(body.version,1,2147483647), p_answers: body.answers?.map(v=>integer(v,0,3)) ?? null });
    }
    return json(await rpc("student_class_assignments", { p_student: user.id }));
  } catch (e) { return staffError(e); }
}
