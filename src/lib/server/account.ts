import "server-only";
import { getSessionToken, hashSessionToken } from "@/lib/server/auth";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { HttpError, json, staffError } from "@/lib/server/staff-auth";
import { achievementCatalog, type AccountDashboard } from "@/lib/account";
import { accountPreferences } from "@/lib/server/preferences";
import { historyDays } from "@/lib/preferences";

export async function getAccount(days?: number): Promise<AccountDashboard> {
  const token = await getSessionToken();
  if (!token) throw new HttpError(401, "Требуется вход в систему.");
  const range = days ?? historyDays((await accountPreferences()).date_range);
  const { data, error } = await getSupabaseAdmin().rpc("get_account_dashboard", { p_token_hash: hashSessionToken(token), p_days: range });
  if (error?.code === "P0401") throw new HttpError(401, "Требуется вход в систему.");
  if (error) throw error;
  return data;
}
export async function accountResponse(part: "stats" | "achievements" | "streak" | "daily_rewards") {
  try {
    const account = await getAccount();
    if (part === "achievements") return json({ achievements: achievementCatalog.map(item => {
      const saved = account.achievements.find(achievement => achievement.achievement_id === item.id);
      return { ...item, unlocked: Boolean(saved), unlocked_at: saved?.unlocked_at ?? null };
    }) });
    return json({ [part]: account[part], ...(part === "stats" ? { history: account.history } : {}) });
  }
  catch (error) { return staffError(error); }
}
