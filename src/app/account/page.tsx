import { pageBootstrap } from "@/lib/server/bootstrap";
import { defaultPreferences, historyDays } from "@/lib/preferences";
import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { getAccount } from "@/lib/server/account";
import { AccountPage } from "@/components/AccountPage";
import { classSummaries, personalAccount } from "@/lib/server/classes";
import { pageMetadata } from "@/lib/site";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/account", "Личный кабинет");
export default async function Page() {
  const user = await getPageUser();
  const [account, staff, classes] = await Promise.all([pageBootstrap().then(data => getAccount(historyDays((data.preferences ?? defaultPreferences).date_range))), getStaff(), personalAccount(user.username) ? classSummaries(user.id) : []]);
  return <AccountPage classes={classes} showTelegram={personalAccount(user.username)} account={account} staff={staff} />;
}
