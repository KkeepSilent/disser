import { validateLessonVideo } from "@/lib/server/lesson-video";
import { teacherAccess, field, questions, uuid, invalid, integer, object } from "@/lib/server/classes";
import { HttpError, json, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { tournamentRpc as rpc } from "@/lib/server/tournaments";

export async function GET(request: Request) {
  try {
    const { user, organizations } = await teacherAccess();
    const params = new URL(request.url).searchParams;
    if (params.has("room")) {
      const room = uuid(params.get("room"));
      if (params.has("student")) {
        const page = integer(Number(params.get("page") ?? 1),1,100000);
        return json(await rpc("teacher_student_trades", { p_teacher: user.id, p_class: room, p_student: uuid(params.get("student")), p_offset: (page - 1) * 10 }));
      }
      const report = await rpc("teacher_class_report", { p_teacher: user.id, p_class: room });
      if (!report) throw new HttpError(403, "Нет доступа к классу.");
      return json(report);
    }
    const { data, error } = await getSupabaseAdmin().from("teaching_classes").select("id,name,organization_id").eq("teacher_id", user.id).order("name");
    if (error) throw error;
    return json({ organizations, rooms: data });
  } catch (e) { return staffError(e); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const { user, organizations } = await teacherAccess();
    const body = object(await request.json());
    const db = getSupabaseAdmin();
    if (body.action === "create") {
      if (!organizations.some(o => o.id === body.organization)) throw new HttpError(403, "Нет доступа к классу.");
      const { data, error } = await db.from("teaching_classes").insert({ name: field(body.name,120), organization_id: uuid(body.organization), teacher_id: user.id }).select("id").single();
      if (error) throw error;
      return json(data, 201);
    }
    const room=uuid(body.room);
    if (body.action === "lesson") {
      if (typeof body.published!=="boolean") invalid();
      const id = body.id === null ? null : uuid(body.id);
      const lesson = { p_teacher: user.id, p_class: room, p_id: id, p_version: integer(body.version,0,2147483647), p_title: field(body.title,160), p_material: field(body.material,40000), p_questions: questions(body.questions), p_published: body.published };
      if (body.video === undefined) await rpc("save_class_lesson", lesson);
      else {
        if (id) {
          const owned = await db.from("class_lessons").select("id,teaching_classes!inner(teacher_id)")
            .eq("id", id).eq("class_id", room).eq("teaching_classes.teacher_id", user.id).maybeSingle();
          if (owned.error) throw owned.error;
          if (!owned.data) throw new HttpError(403, "Нет доступа к уроку.");
        }
        const video = await validateLessonVideo(body.video, "class", id ?? undefined);
        await rpc("save_class_lesson_with_video", { ...lesson, p_video: video });
      }
    } else if (body.action === "note") await rpc("save_class_note", { p_teacher: user.id, p_class: room, p_trade: uuid(body.trade), p_note: field(body.note,1000) });
    else if (body.action === "remove") {
      const { data, error } = await db.from("teaching_classes").select("id").eq("teacher_id", user.id).eq("id", room).maybeSingle();
      if (error) throw error;
      if (!data) throw new HttpError(403, "Нет доступа к классу.");
      const result = await db.from("class_members").delete().eq("class_id", data.id).eq("student_id", uuid(body.student));
      if (result.error) throw result.error;
    } else invalid();
    return json({ ok: true });
  } catch (e) { return staffError(e); }
}
