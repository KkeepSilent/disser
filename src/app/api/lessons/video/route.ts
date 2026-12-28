import { randomUUID } from "node:crypto";
import { LESSON_VIDEO_MAX_BYTES, VIDEO_MIME, parseLessonVideo } from "@/lib/lesson-video";
import { requireUser, unauthorized } from "@/lib/server/auth";
import { classUser, teacherAccess, uuid, object } from "@/lib/server/classes";
import { assertCourseAccess } from "@/lib/server/course";
import { lessonVideoStorage } from "@/lib/server/lesson-video";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { HttpError, json, requireStaffRoles, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

function scopeOf(value: unknown): "course" | "class" {
  if (value === "course" || value === "class") return value;
  throw new HttpError(400, "Неизвестный тип урока.");
}
const notFound = () => new HttpError(404, "Видео урока недоступно.");

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const body = object(await request.json());
    const scope = scopeOf(body.scope);
    const id = uuid(body.lessonId).toLowerCase();
    const db = getSupabaseAdmin();
    if (scope === "course") {
      await requireStaffRoles(["admin", "moderator"]);
      const lesson = await db.from("course_lessons").select("id").eq("id", id).maybeSingle();
      if (lesson.error) throw lesson.error;
      if (!lesson.data) throw notFound();
    } else {
      const { user } = await teacherAccess();
      const lesson = await db.from("class_lessons").select("id,teaching_classes!inner(teacher_id)")
        .eq("id", id).eq("teaching_classes.teacher_id", user.id).maybeSingle();
      if (lesson.error) throw lesson.error;
      if (!lesson.data) throw notFound();
    }
    if (typeof body.mime !== "string" || !Object.hasOwn(VIDEO_MIME, body.mime) ||
        typeof body.size !== "number" || !Number.isSafeInteger(body.size) || body.size < 1 || body.size > LESSON_VIDEO_MAX_BYTES) {
      throw new HttpError(400, "Допустимы MP4 и WebM до 50 МБ.");
    }
    await enforceRequestLimit(request, "lesson-video-upload", 8);
    const path = `${scope}/${id}/${randomUUID()}.${VIDEO_MIME[body.mime as keyof typeof VIDEO_MIME]}`;
    const { data, error } = await lessonVideoStorage().createSignedUploadUrl(path, { upsert: false });
    if (error) throw error;
    return json({ path, uploadUrl: data.signedUrl });
  } catch (error) { return staffError(error); }
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const scope = scopeOf(params.get("scope"));
    const id = uuid(params.get("lessonId")).toLowerCase();
    const db = getSupabaseAdmin();
    let value: unknown;
    if (scope === "course") {
      const user = await requireUser();
      if (!user) return unauthorized();
      const lesson = await db.from("course_lessons").select("video").eq("id", id).eq("published", true).maybeSingle();
      if (lesson.error) throw lesson.error;
      if (!lesson.data) throw notFound();
      await assertCourseAccess(user.id, id);
      value = lesson.data.video;
    } else {
      const user = await classUser();
      const lesson = await db.from("class_lessons").select("video,class_id").eq("id", id).eq("published", true).maybeSingle();
      if (lesson.error) throw lesson.error;
      if (!lesson.data) throw notFound();
      const membership = await db.from("class_members").select("class_id").eq("class_id", lesson.data.class_id).eq("student_id", user.id).maybeSingle();
      if (membership.error) throw membership.error;
      if (!membership.data) throw notFound();
      value = lesson.data.video;
    }
    const video = parseLessonVideo(value);
    if (video?.kind !== "file" || !video.path.startsWith(`${scope}/${id}/`)) throw notFound();
    const { data, error } = await lessonVideoStorage().createSignedUrl(video.path, 30 * 60);
    if (error) throw notFound();
    return json({ src: data.signedUrl });
  } catch (error) { return staffError(error); }
}
