import { redirect } from "next/navigation";
import { SignupForm } from "@/components/SignupForm";
import { pageMetadata } from "@/lib/site";
import { requireUser } from "@/lib/server/auth";

export const metadata = pageMetadata("/auth/signup", "Регистрация");
export const dynamic = "force-dynamic";
export default async function SignUp() {
  if (await requireUser()) redirect("/");
  return <SignupForm />;
}
