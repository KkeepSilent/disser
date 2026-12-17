"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";

export function AppNavigation() {
  const pathname = usePathname();
  const { t } = useLanguage();

  return <nav className="mt-2 grid w-full max-w-lg grid-cols-4 gap-2 text-sm font-semibold">
    {[{ href: "/", label: "Симулятор" }, { href: "/tournaments", label: "Турниры" }, { href: "/obuchenie", label: "Обучение" }, { href: "/storage", label: "Хранилище" }].map(({ href, label }) => {
      const active = pathname === href;
      return <Link prefetch={false} key={href} href={href} aria-current={active ? "page" : undefined}
        className={`rounded-md px-2 py-1 text-center ${active ? "bg-accent/10 text-accent hover:bg-accent/15" : "text-muted hover:bg-paper"}`}>
        {t(label)}
      </Link>;
    })}
  </nav>;
}
