import { field, integer, personalAccount, object } from "@/lib/server/classes";
import { HttpError, json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { tournamentRpc as rpc } from "@/lib/server/tournaments";

export async function GET() {
  try {
    await requireStaff(true);
    const { data, error } = await getSupabaseAdmin().from("teaching_organizations").select("id,name,seats,organization_teachers(app_users(username),teaching_classes(class_members(student_id)))").order("name");
    if (error) throw error;
    return json(data.map(o => ({ id: o.id, name: o.name, seats: o.seats,
      teachers: o.organization_teachers.map(r => (r.app_users as unknown as { username: string }).username),
      used: new Set(o.organization_teachers.flatMap(t => t.teaching_classes.flatMap(c => c.class_members.map(m => m.student_id)))).size })));
  } catch (e) { return staffError(e); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request); await requireStaff(true);
    const body = object(await request.json());
    const teacher=field(body.teacher,64,true);
    if (!personalAccount(teacher.toLowerCase())) throw new HttpError(400, "Требуется личный аккаунт.");
    await rpc("configure_teaching_organization", { p_name: field(body.name,120), p_seats: integer(body.seats,0,100000), p_teacher: teacher });
    return json({ ok: true });
  } catch (e) { return staffError(e); }
}
