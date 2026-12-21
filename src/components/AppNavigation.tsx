"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";

export function AppNavigation() {
  const pathname = usePathname();
  const { t } = useLanguage();

  return <nav className="mt-2 grid w-full grid-cols-2 gap-1 text-sm font-semibold sm:flex sm:flex-wrap sm:gap-2">
    {[{ href: "/", label: "Симулятор" }, { href: "/tournaments", label: "Турниры" }, { href: "/obuchenie", label: "Обучение" }, { href: "/storage", label: "Хранилище" }].map(({ href, label }) => {
      const active = pathname === href;
      return <Link prefetch={false} key={href} href={href} aria-current={active ? "page" : undefined}
        className={`whitespace-nowrap rounded-md px-3 py-1.5 text-center ${active ? "bg-accent/10 text-accent hover:bg-accent/15" : "text-muted hover:bg-paper"}`}>
        {t(label)}
      </Link>;
    })}
  </nav>;
}
