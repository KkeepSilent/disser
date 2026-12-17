import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { accountPreferences } from "@/lib/server/preferences";
import { AccountSettings } from "@/components/AccountSettings";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/account/settings", "Настройки аккаунта");
export default async function Page() {
  const user = await getPageUser();
  const [preferences, staff] = await Promise.all([accountPreferences(), getStaff()]);
  return <AccountSettings user={user} staff={staff} initial={preferences} />;
}
