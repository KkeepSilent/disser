import { TradeApp } from "@/components/TradeApp";
import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";
import { personalAccount, studentTradeNotes } from "@/lib/server/classes";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  const query = await searchParams;
  const notes = personalAccount(user.username) ? await studentTradeNotes(user.id) : [];
  return <TradeApp user={user} staff={staff} practiceLessonId={query.lesson} notes={notes} />;
}
