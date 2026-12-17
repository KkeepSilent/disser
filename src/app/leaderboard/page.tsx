import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { Leaderboard } from "@/components/Leaderboard";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/leaderboard", "Таблица лидеров");
export default async function Page() {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  return <Leaderboard user={user} staff={staff} />;
}
