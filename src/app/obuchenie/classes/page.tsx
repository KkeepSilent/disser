import { notFound } from "next/navigation";
import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { teacherOrganizations, personalAccount } from "@/lib/server/classes";
import { AppHeader } from "@/components/AppHeader";
import { TeacherClasses } from "@/components/TeacherClasses";
export default async function Page() {
  const user = await getPageUser();
  if (!personalAccount(user.username)) notFound();
  const organizations = await teacherOrganizations(user.id);
  if (!organizations.length) notFound();
  return <main className="mx-auto min-h-screen max-w-7xl px-4 py-5"><AppHeader username={user.username} balance={user.balance} staff={await getStaff()} />
    <TeacherClasses organizations={organizations} /></main>;
}
