"use client";
import Link from "next/link";
import { useLanguage } from "@/components/LanguageProvider";
const cat = String.raw`
        /\_/\
       ( o.o )    .---.
        / >----->(  $  )
       /|   |\    '---'
      (_|___|_)

       4  4   000   4  4
       4  4  0   0  4  4
       4444  0   0  4444
          4  0   0     4
          4   000      4
`;
export default function NotFound() {
  const { t } = useLanguage(), label = t("На главную");
  const border = `+${"-".repeat(label.length + 4)}+`;
  return <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-4 py-8 text-center"><pre aria-hidden className="max-w-full overflow-x-auto font-mono text-sm leading-5 text-olive sm:text-base">{cat}</pre><h1 className="mt-5 font-mono text-xl font-bold">{t("Страница не найдена")}</h1><p className="mt-3 font-mono text-sm text-muted">{t("Проверьте адрес или вернитесь в симулятор.")}</p><Link className="mt-5 whitespace-pre rounded p-2 font-mono text-sm font-semibold text-accent hover:bg-accent/10" href="/" aria-label={label}>{`${border}\n|  ${label}  |\n${border}`}</Link></main>;
}
