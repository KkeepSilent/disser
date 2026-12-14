import { redirect } from "next/navigation";
import { requireUser } from "@/lib/server/auth";
import { LoginForm } from "@/components/LoginForm";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata("/login", "Вход");

export const dynamic = "force-dynamic";
export default async function Page() {
  if (await requireUser()) redirect("/");
  return <LoginForm />;
}
