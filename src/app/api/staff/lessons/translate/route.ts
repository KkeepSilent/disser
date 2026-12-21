import { translateLesson, type LessonLanguage } from "@/lib/lesson-translation";
import { translateTexts } from "@/lib/server/translate-lesson";
import { HttpError, json, requireStaffRoles, sameOrigin, staffError } from "@/lib/server/staff-auth";

export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await requireStaffRoles(["admin", "moderator"]);
    const body = await request.json();
    if (body?.source !== "ru" && body?.source !== "en") throw new HttpError(400, "Выберите язык оригинала.");
    if (body?.target !== undefined && body.target !== "kk") throw new HttpError(400, "Некорректный язык перевода.");
    try {
      const lesson = await translateLesson(body.lesson, body.source as LessonLanguage, translateTexts, body.target);
      return json({ lesson });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, error instanceof Error ? error.message : "Некорректный урок.");
    }
  } catch (error) { return staffError(error); }
}
