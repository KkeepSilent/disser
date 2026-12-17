import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { StoragePage } from "@/components/StoragePage";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/storage", "Хранилище");
export default async function Page() {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  return <StoragePage user={user} staff={staff} />;
}
