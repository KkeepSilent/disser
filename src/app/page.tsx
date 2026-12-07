import { TradeApp } from "@/components/TradeApp";
import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  return <TradeApp user={user} staff={staff} />;
}
