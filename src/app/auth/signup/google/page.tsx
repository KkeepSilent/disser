import { redirect } from "next/navigation";
import { GoogleSignupForm } from "@/components/GoogleSignupForm";
import { requireUser } from "@/lib/server/auth";
import { getGoogleRegistration } from "@/lib/server/google-registration";
import { pageMetadata } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/auth/signup/google", "Завершить регистрацию");
export default async function Page() {
  if (await requireUser()) redirect("/");
  const registration = await getGoogleRegistration();
  if (!registration) redirect("/login?auth_error=google_registration");
  return <GoogleSignupForm email={registration.email} />;
}
