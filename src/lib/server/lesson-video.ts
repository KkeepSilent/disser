import "server-only";
import { LESSON_VIDEO_BUCKET, LESSON_VIDEO_MAX_BYTES, VIDEO_MIME, parseLessonVideo, type VideoScope } from "@/lib/lesson-video";
import { HttpError } from "./staff-auth";
import { getSupabaseAdmin } from "./supabase-admin";

export const lessonVideoStorage = () => getSupabaseAdmin().storage.from(LESSON_VIDEO_BUCKET);

export async function validateLessonVideo(value: unknown, scope: VideoScope, lessonId?: string) {
  let video;
  try { video = parseLessonVideo(value); } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
  if (video?.kind === "file") {
    if (!lessonId || !video.path.startsWith(`${scope}/${lessonId.toLowerCase()}/`)) {
      throw new HttpError(400, "Загрузите файл для этого урока.");
    }
    const { data, error } = await lessonVideoStorage().info(video.path);
    if (error || !data || typeof data.contentType !== "string" || !Object.hasOwn(VIDEO_MIME, data.contentType) || !video.path.endsWith(`.${VIDEO_MIME[data.contentType as keyof typeof VIDEO_MIME]}`) || typeof data.size !== "number" || !Number.isFinite(data.size) || data.size <= 0 || data.size > LESSON_VIDEO_MAX_BYTES) {
      throw new HttpError(400, "Файл видео не загружен или не соответствует ограничениям.");
    }
  }
  return video;
}
