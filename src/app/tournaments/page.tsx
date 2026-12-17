import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { TournamentPage } from "@/components/TournamentPage";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/tournaments", "Турниры");
export default async function Page() {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  return <TournamentPage user={user} staff={staff} />;
}
