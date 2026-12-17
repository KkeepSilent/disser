import { pageBootstrap } from "@/lib/server/bootstrap";
import { defaultPreferences, historyDays } from "@/lib/preferences";
import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { getAccount } from "@/lib/server/account";
import { AccountPage } from "@/components/AccountPage";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/account", "Личный кабинет");
export default async function Page() {
  await getPageUser();
  const [account, staff] = await Promise.all([pageBootstrap().then(data => getAccount(historyDays((data.preferences ?? defaultPreferences).date_range))), getStaff()]);
  return <AccountPage account={account} staff={staff} />;
}
