import { cookies } from "next/headers";
import { digestToken, json, sameOrigin, STAFF_COOKIE, staffError } from "@/lib/server/staff-auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const cookieStore = await cookies();
    const token = cookieStore.get(STAFF_COOKIE)?.value;
    if (token) {
      const { error } = await getSupabaseAdmin().from("staff_sessions").delete().eq("token_hash", digestToken(token));
      if (error) throw error;
    }
    cookieStore.set(STAFF_COOKIE, "", { httpOnly: true, sameSite: "strict", path: "/", maxAge: 0 });
    return json({ ok: true });
  } catch (error) { return staffError(error); }
}
