import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, requireStaffRoles, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { validateLesson } from "@/lib/learning";

export async function GET() {
  try {
    await requireStaffRoles(["admin", "moderator"]);
    const { data, error } = await getSupabaseAdmin().from("course_lessons").select("id,slug,position,duration_minutes,published,version,content,quiz").order("position").order("slug");
    if (error) throw error;
    return json({ lessons: data });
  } catch (error) { return staffError(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const staff = await requireStaffRoles(["admin", "moderator"]);
    let value;
    try { value = validateLesson(await request.json()); } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Некорректный урок."); }
    const { data, error } = await getSupabaseAdmin().from("course_lessons").insert({ ...value, updated_by: staff.id }).select("id,version").single();
    if (error?.code === "23505") throw new HttpError(409, "Код урока уже занят.");
    if (error) throw error;
    return json({ lesson: data }, 201);
  } catch (error) { return staffError(error); }
}
