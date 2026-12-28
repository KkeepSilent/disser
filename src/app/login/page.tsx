import { redirect } from "next/navigation";
import { pageBootstrap } from "@/lib/server/bootstrap";
import { LoginForm } from "@/components/LoginForm";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata("/login", "Вход");

export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ auth_error?: string }> }) {
  if ((await pageBootstrap()).user) redirect("/");
  const { auth_error: reason } = await searchParams;
  const errors: Record<string, string> = {
    google_state: "Сессия входа через Google истекла. Нажмите кнопку ещё раз.",
    google_registration: "Срок завершения регистрации истёк. Войдите через Google ещё раз.",
    google_cancelled: "Вход через Google отменён.",
    google_failed: "Не удалось войти через Google. Попробуйте ещё раз или используйте логин и пароль.",
    google_limit: "Слишком много регистраций с одного IP. Попробуйте позже."
  };
  return <LoginForm initialError={typeof reason === "string" && Object.hasOwn(errors, reason) ? errors[reason] : ""} />;
}
