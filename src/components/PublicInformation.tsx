"use client";
import Link from "next/link";
import { Fragment } from "react";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";
import { pick } from "@/lib/translations";
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/public-contact";

type Text = { ru: string; en: string; kk?: string };
export type InformationSection = {
  id?: string;
  title: Text;
  text: Text;
  items?: Text[];
  links?: { href: string; label: Text }[];
  table?: { caption: Text; headers: Text[]; rows: Text[][] };
};

function ContactText({ text }: { text: string }) {
  return text.split(SUPPORT_EMAIL).map((part, index) => <Fragment key={index}>{index > 0 && <a className="break-all text-accent underline" href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a>}{part}</Fragment>);
}

export function PublicInformation({ title, sections, introduction, showContents = false }: { title: Text; sections: InformationSection[]; introduction?: Text; showContents?: boolean }) {
  const { language, t } = useLanguage();
  return <main className="mx-auto min-h-screen max-w-4xl px-4 py-6 sm:px-6">
    <header className="panel mb-6 flex items-center justify-between gap-4 rounded-lg p-5"><Link className="font-display text-xl font-semibold" href="/">TradeMind Education</Link><LanguageToggle /></header>
    <article className="panel min-w-0 space-y-6 rounded-lg p-5 sm:p-6">
      <div><h1 className="text-3xl">{pick(title, language)}</h1><p className="mt-3 text-sm text-steel"><time dateTime="2026-12-17">{pick({ ru: "Редакция от 17 декабря 2026 года", kk: "2026 жылғы 17 желтоқсандағы редакция", en: "Last updated: 17 December 2026" }, language)}</time> · KkeepSilent</p></div>
      {introduction && <p className="leading-7 text-muted"><ContactText text={pick(introduction, language)} /></p>}
      {showContents && <nav aria-label={pick({ ru: "Содержание документа", kk: "Құжат мазмұны", en: "Document contents" }, language)} className="rounded-md bg-paper p-4"><h2 className="mb-2 text-lg">{pick({ ru: "Содержание", kk: "Мазмұны", en: "Contents" }, language)}</h2><ol className="grid gap-x-5 gap-y-1 text-sm sm:grid-cols-2">{sections.map((section, index) => <li key={section.id ?? index}><a className="inline-flex min-h-11 items-center text-steel underline" href={`#${section.id ?? `document-section-${index + 1}`}`}>{pick(section.title, language)}</a></li>)}</ol></nav>}
      {sections.map((section, index) => <section id={section.id ?? `document-section-${index + 1}`} className="scroll-mt-6" key={section.id ?? index}>
        <h2 className="mb-3 text-xl">{pick(section.title, language)}</h2>
        <div className="space-y-3">{pick(section.text, language).split(/\n\n+/).map((paragraph, i) => <p key={i} className="whitespace-pre-line leading-7 text-muted"><ContactText text={paragraph} /></p>)}</div>
        {section.items && <ul className="mt-3 list-disc space-y-2 pl-5 leading-7 text-muted">{section.items.map((item, i) => <li key={i}><ContactText text={pick(item, language)} /></li>)}</ul>}
        {section.table && <div className="mt-4 overflow-x-auto rounded-md border border-ink/15"><table className="w-full min-w-[32rem] text-left text-sm"><caption className="sr-only">{pick(section.table.caption, language)}</caption><thead className="bg-paper"><tr>{section.table.headers.map((header, i) => <th key={i} scope="col" className="px-4 py-3 font-semibold">{pick(header, language)}</th>)}</tr></thead><tbody className="divide-y divide-ink/15">{section.table.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} className="px-4 py-3 align-top leading-6 text-muted"><ContactText text={pick(cell, language)} /></td>)}</tr>)}</tbody></table></div>}
        {section.links && <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1">{section.links.map(link => <li key={link.href}><Link className="inline-flex min-h-11 items-center text-accent underline" href={link.href}>{pick(link.label, language)}</Link></li>)}</ul>}
      </section>)}
      <address className="border-t border-ink/15 pt-5 not-italic"><p className="text-sm text-muted">{pick({ ru: "Связь с автором проекта", kk: "Жоба авторымен байланыс", en: "Contact the project author" }, language)}</p><a className="inline-flex min-h-11 break-all items-center text-accent underline" href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a></address>
      <Link className="inline-flex min-h-11 items-center text-accent underline" href="/contact">{t("Обратная связь")}</Link>
    </article>
  </main>;
}
