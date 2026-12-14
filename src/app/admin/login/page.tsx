import { redirect } from "next/navigation";
import { getStaff } from "@/lib/server/staff-auth";
import { StaffLogin } from "@/components/StaffLogin";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata("/admin/login", "Вход сотрудника");

export const dynamic = "force-dynamic";
export default async function Page() {
  if (await getStaff()) redirect("/admin");
  return <StaffLogin />;
}
