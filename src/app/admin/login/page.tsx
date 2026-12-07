import { redirect } from "next/navigation";
import { getStaff } from "@/lib/server/staff-auth";
import { StaffLogin } from "@/components/StaffLogin";

export const dynamic = "force-dynamic";
export default async function Page() {
  if (await getStaff()) redirect("/admin");
  return <StaffLogin />;
}
