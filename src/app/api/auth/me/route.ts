import { errorResponse, requireUser, unauthorized } from "@/lib/server/auth";
import { json } from "@/lib/server/staff-auth";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    return user ? json({ user }) : unauthorized();
  } catch (error) { return errorResponse(error); }
}
