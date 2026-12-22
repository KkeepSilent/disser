import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { pageBootstrap } from "@/lib/server/bootstrap";
import { defaultPreferences } from "@/lib/preferences";
import { AccountSettings } from "@/components/AccountSettings";
import { personalAccount } from "@/lib/server/classes";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/account/settings", "Настройки аккаунта");
export default async function Page() {
  const user = await getPageUser();
  const [preferences, staff] = await Promise.all([pageBootstrap().then(data => data.preferences ?? defaultPreferences), getStaff()]);
  return <AccountSettings showTelegram={personalAccount(user.username)} user={user} staff={staff} initial={preferences} />;
}
