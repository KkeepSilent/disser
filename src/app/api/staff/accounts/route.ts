import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { json, requireStaff, sameOrigin, staffError } from "@/lib/server/staff-auth";
import { manageStaff, staffValues } from "@/lib/server/staff-management";

export async function GET() {
  try {
    await requireStaff(true);
    const { data, error } = await getSupabaseAdmin().from("staff_accounts").select("id,username,role,disabled,created_at").order("created_at");
    if (error) throw error;
    return json({ accounts: data });
  } catch (error) { return staffError(error); }
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    await requireStaff(true);
    return json(await manageStaff(null, await staffValues(await request.json(), true)), 201);
  } catch (error) { return staffError(error); }
}
