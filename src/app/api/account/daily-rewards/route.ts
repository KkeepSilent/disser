import { pageBootstrap } from "@/lib/server/bootstrap";
import { json, staffError } from "@/lib/server/staff-auth";
export async function GET() {
  try {
    const data = await pageBootstrap();
    return data.user ? json({ daily_rewards: data.rewards }) : json({ error: "Требуется вход в систему." }, 401);
  } catch (error) { return staffError(error); }
}
