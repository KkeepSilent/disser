import { LearningPage } from "@/components/LearningPage";
import { pageBootstrap } from "@/lib/server/bootstrap";
import { getPageUser } from "@/lib/server/auth";
import { pageMetadata } from "@/lib/site";
import { classSummaries, personalAccount, teacherOrganizations, studentTradeNotes } from "@/lib/server/classes";
import { tournamentRpc } from "@/lib/server/tournaments";
export const metadata = pageMetadata("/obuchenie", "Обучение");

export const dynamic = "force-dynamic";

export default async function Page() {
  const [user, { staff }] = await Promise.all([getPageUser(), pageBootstrap()]);
  const personal = personalAccount(user.username);
  const [organizations, assignments, notes, classes] = personal ? await Promise.all([teacherOrganizations(user.id), tournamentRpc("student_class_assignments", { p_student: user.id }), studentTradeNotes(user.id), classSummaries(user.id)]) : [[], [], [], []];
  return <LearningPage classes={classes} user={user} staff={staff} personal={personal} teacher={organizations.length > 0} assignments={assignments} notes={notes} />;
}
