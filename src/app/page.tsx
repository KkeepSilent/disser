import { TradeApp } from "@/components/TradeApp";
import { getPageUser } from "@/lib/server/auth";
import { getStaff } from "@/lib/server/staff-auth";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const [user, staff] = await Promise.all([getPageUser(), getStaff()]);
  const query = await searchParams;
  return <TradeApp user={user} staff={staff} practiceLessonId={query.lesson} />;
}
