import { LearningPage } from "@/components/LearningPage";
import { getStaff } from "@/lib/server/staff-auth";
import { getPageUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  return <LearningPage user={user} staff={staff} />;
}
