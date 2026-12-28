import { pageBootstrap } from "@/lib/server/bootstrap";
import type { Metadata } from "next";
import "./fonts.css";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageProvider";
import { siteUrl } from "@/lib/site";
import { ErrorMonitoring } from "@/components/ErrorMonitoring";
import { SiteFooter } from "@/components/SiteFooter";
import { PreferencesProvider } from "@/components/PreferencesProvider";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "MarketLab", statusBarStyle: "default" },
  icons: { apple: "/icons/icon-180.png" },
  title: "MarketLab — тренажёр торговых решений",
  description: "Учебный симулятор рынка с движением цены по свечам, виртуальным балансом и наставником по управлению риском.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/" },
  openGraph: { title: "MarketLab", description: "Учебный тренажёр торговых решений и управления риском.", images: ["/opengraph-image"], type: "website", url: "/" }
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const bootstrap = await pageBootstrap();
  return (
    <html lang="ru" suppressHydrationWarning className={bootstrap.preferences?.theme === "dark" ? "dark" : undefined}>
      <body><PreferencesProvider initial={bootstrap.preferences}><LanguageProvider><ErrorMonitoring enabled={Boolean(process.env.SENTRY_DSN)} />{children}<SiteFooter /></LanguageProvider></PreferencesProvider></body>
    </html>
  );
}
