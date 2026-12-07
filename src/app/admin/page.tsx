import { redirect } from "next/navigation";
import { getStaff } from "@/lib/server/staff-auth";
import { StaffDashboard } from "@/components/StaffDashboard";

export const dynamic = "force-dynamic";
export default async function Page() {
  const staff = await getStaff();
  if (!staff) redirect("/admin/login");
  return <StaffDashboard staff={staff} />;
}
