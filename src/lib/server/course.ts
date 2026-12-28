import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { digestToken, isLocalRequest } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError } from "@/lib/server/staff-auth";

export async function learnerHash(request: Request, create = false, userId?: string) {
  const store = await cookies();
  if (userId) {
    const legacy = store.get("trademind_learner")?.value;
    if (create && legacy && /^[a-f0-9]{64}$/.test(legacy) && store.get("trademind_course_linked")?.value !== userId) {
      const { error } = await getSupabaseAdmin().rpc("claim_course_progress", { p_user_id: userId, p_legacy_hash: digestToken(legacy) });
      if (error) throw error;
      store.set("trademind_course_linked", userId, { httpOnly: true, sameSite: "lax", secure: !isLocalRequest(request), path: "/", maxAge: 365 * 86400 });
    }
    return digestToken(`user:${userId}`);
  }
  let token = store.get("trademind_learner")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (!create) return null;
    token = randomBytes(32).toString("hex");
    const local = isLocalRequest(request);
    store.set("trademind_learner", token, { httpOnly: true, sameSite: "lax", secure: !local, path: "/", maxAge: 365 * 86400 });
  }
  return digestToken(token);
}

export async function assertCourseAccess(userId: string, lessonId: string) {
  const { data, error } = await getSupabaseAdmin().rpc("can_access_course_lesson", { p_user_id: userId, p_lesson_id: lessonId });
  if (error) throw error;
  if (!data) throw new HttpError(403, "Сначала завершите предыдущий урок: тест и практику.");
}

/** Both schema versions are supported during rollout of the video migration.
 * Only explicitly listed columns may cross the API boundary. */
export async function listCourseLessons(publishedOnly: boolean) {
  const query = getSupabaseAdmin().from("course_lessons").select("*");
  if (publishedOnly) query.eq("published", true);
  const { data, error } = await query.order("position").order("slug");
  if (error) throw error;
  return data.map(({ id, slug, position, duration_minutes, published, version, content, quiz, video }) =>
    ({ id, slug, position, duration_minutes, published, version, content, quiz, video }));
}
