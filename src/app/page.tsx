import { TradeApp } from "@/components/TradeApp";
import { getPageUser } from "@/lib/server/auth";
import { pageBootstrap } from "@/lib/server/bootstrap";
import { personalAccount, studentTradeNotes } from "@/lib/server/classes";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const [user, { staff }] = await Promise.all([getPageUser(), pageBootstrap()]);
  const query = await searchParams;
  const notes = personalAccount(user.username) ? studentTradeNotes(user.id) : undefined;
  return <TradeApp user={user} staff={staff} practiceLessonId={query.lesson} notes={notes} />;
}
