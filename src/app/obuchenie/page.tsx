import { LearningPage } from "@/components/LearningPage";
import { getStaff } from "@/lib/server/staff-auth";
import { getPageUser } from "@/lib/server/auth";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata("/obuchenie", "Обучение");

export const dynamic = "force-dynamic";

export default async function Page() {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  return <LearningPage user={user} staff={staff} />;
}
