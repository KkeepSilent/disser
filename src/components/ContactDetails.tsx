"use client";
import { pick } from "@/lib/translations";
import Link from "next/link";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/public-contact";
import { ContactMessageForm } from "@/components/ContactMessageForm";

export function ContactDetails() {
  const { t, language } = useLanguage();
  return <main className="mx-auto min-h-screen max-w-2xl px-4 py-8"><section className="panel rounded-lg p-6">
    <header className="mb-5 flex items-center justify-between gap-4"><h1 className="text-3xl">{t("Обратная связь")}</h1><LanguageToggle /></header>
    <p className="leading-7 text-muted">{pick({ ru: "По вопросам работы TradeMind Education, доступа, материалов и своих данных напишите автору проекта KkeepSilent.", kk: "TradeMind Education жұмысы, қолжетімділік, материалдар және өз деректеріңіз бойынша жоба авторы KkeepSilent-ке жазыңыз.", en: "Contact the project author, KkeepSilent, about TradeMind Education, access, materials or your information." }, language)}</p>
    <a className="my-3 inline-flex min-h-11 break-all items-center text-lg text-accent underline" href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>
    <p className="mb-5 text-sm leading-6 text-muted">{pick({ ru: "Ссылка откроет ваше почтовое приложение. Укажите тему, логин при необходимости и описание вопроса. Не отправляйте пароли и финансовые реквизиты.", kk: "Сілтеме пошта қолданбаңызды ашады. Тақырыпты, қажет болса логинді және сұрақтың сипаттамасын көрсетіңіз. Құпиясөздер мен қаржылық деректемелерді жібермеңіз.", en: "The link opens your email application. Include a subject, your username if relevant and a description. Do not send passwords or financial credentials." }, language)}</p>
    <ContactMessageForm />
    <Link className="mt-5 inline-flex min-h-11 items-center text-accent underline" href="/privacy">{t("Политика данных")}</Link>
  </section></main>;
}
