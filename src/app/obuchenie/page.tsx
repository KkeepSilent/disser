import { LearningPage } from "@/components/LearningPage";
import { getStaff } from "@/lib/server/staff-auth";

export const dynamic = "force-dynamic";

export default async function Page() { return <LearningPage staff={await getStaff()} />; }
