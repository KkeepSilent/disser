"use client";
import { pick } from "@/lib/translations";
import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";

export function ContactMessageForm() {
  const { t, language } = useLanguage();
  const [pending, setPending] = useState(false), [error, setError] = useState(""), [sent, setSent] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return;
    const form = event.currentTarget;
    setPending(true); setError("");
    try {
      const response = await fetch("/api/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(new FormData(form))), signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Не удалось отправить сообщение.");
      form.reset(); setSent(true);
    } catch (error) { setError(error instanceof Error ? error.message : "Не удалось отправить сообщение."); }
    finally { setPending(false); }
  }
  return <section className="mt-6 border-t border-ink/15 pt-5" aria-label={t("Написать обращение")}>
    <h2 className="text-xl">{t("Написать обращение")}</h2>
    <p className="my-3 text-sm leading-6 text-muted">{pick({ ru: "Обращение сохранится в кабинете администратора. Укажите email для ответа. Для прямого письма используйте адрес выше.", kk: "Өтініш әкімші кабинетінде сақталады. Жауап алу үшін email көрсетіңіз. Тікелей хат жіберу үшін жоғарыдағы мекенжайды пайдаланыңыз.", en: "Your enquiry will be saved in the administrator's dashboard. Include an email address for a reply. Use the address above to send an email directly." }, language)}</p>
    {sent ? <div role="status" className="rounded-md bg-mint/20 p-4"><p>{t("Сообщение сохранено и доступно автору проекта.")}</p><button type="button" className="mt-2 min-h-11 text-accent underline" onClick={() => setSent(false)}>{t("Написать ещё")}</button></div> : <form onSubmit={submit}><fieldset disabled={pending} className="space-y-4">
      <label className="block text-sm font-medium">{t("Имя")}<input name="name" autoComplete="name" required minLength={2} maxLength={80} className="mt-1 min-h-11 w-full rounded-md border border-ink/20 bg-white px-3" /></label>
      <label className="block text-sm font-medium">Email<input name="email" autoComplete="email" type="email" required maxLength={254} className="mt-1 min-h-11 w-full rounded-md border border-ink/20 bg-white px-3" /></label>
      <label className="block text-sm font-medium">{t("Сообщение")}<textarea name="message" required minLength={20} maxLength={5000} rows={5} aria-invalid={Boolean(error)} aria-describedby={`contact-storage${error ? " contact-error" : ""}`} className="mt-1 w-full rounded-md border border-ink/20 bg-white p-3" /></label>
      <div hidden aria-hidden="true"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <p id="contact-storage" className="text-xs leading-5 text-muted">{t("Имя, email и сообщение сохраняются для обработки обращения. Подробнее — в политике данных.")}</p>
      {error && <p id="contact-error" role="alert" className="text-sm text-coral-deep">{t(error)}</p>}
      <button className="min-h-11 rounded-md bg-accent px-5 text-white disabled:opacity-50">{t(pending ? "Отправляем…" : "Отправить")}</button>
    </fieldset></form>}
  </section>;
}
