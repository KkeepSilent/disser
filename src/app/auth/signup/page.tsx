import Link from "next/link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata("/auth/signup", "Учебный доступ");
export default function SignUp() {
  return <main className="mx-auto min-h-screen max-w-xl px-6 py-12"><section className="panel rounded-lg p-6"><h1 className="text-2xl">Учебный доступ</h1><p className="mt-4 leading-7 text-muted">Самостоятельная регистрация пока не открыта. Для знакомства используйте учебный аккаунт edu с паролем 123. Индивидуальную учётную запись выдаёт администратор.</p><Link className="mt-6 inline-flex min-h-11 items-center rounded-md bg-accent px-4 text-white" href="/login">Войти в симулятор</Link></section></main>;
}
