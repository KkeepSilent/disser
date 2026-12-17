import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";
import type { UserPreferences } from "@/lib/preferences";
import type { AccountDashboard } from "@/lib/account";
type Bootstrap = { user: AppUser | null; staff: StaffUser | null; preferences: UserPreferences | null; rewards: AccountDashboard["daily_rewards"] };
// React cache is scoped to the current server render, never shared across visitors.
export const pageBootstrap = cache(async (): Promise<Bootstrap> => {
  const jar = await cookies();
  const hash = (name: string) => { const token = jar.get(name)?.value; return token && /^[a-f0-9]{64}$/.test(token) ? createHash("sha256").update(token).digest("hex") : null; };
  const userHash = hash("trademind_user"), staffHash = hash("trademind_staff");
  if (!userHash && !staffHash) return { user: null, staff: null, preferences: null, rewards: [] };
  const { data, error } = await getSupabaseAdmin().rpc("get_page_bootstrap", { p_user_hash: userHash, p_staff_hash: staffHash });
  if (error) throw error;
  return { ...data, user: data.user ? { ...data.user, balance: Number(data.user.balance), rewards: data.rewards } : null };
});
