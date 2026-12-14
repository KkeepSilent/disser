import type { Metadata } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";
import { LanguageProvider } from "@/components/LanguageProvider";
import { siteUrl } from "@/lib/site";
import { ErrorMonitoring } from "@/components/ErrorMonitoring";
import { SiteFooter } from "@/components/SiteFooter";

const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-body", display: "swap" });
const playfair = Playfair_Display({ subsets: ["latin", "cyrillic"], variable: "--font-heading", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "TradeMind Education", statusBarStyle: "default" },
  icons: { apple: "/icons/icon-180.png" },
  title: "TradeMind Education — тренажёр торговых решений",
  description: "Учебный симулятор рынка с движением цены по свечам, виртуальным балансом и наставником по управлению риском.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/" },
  openGraph: { title: "TradeMind Education", description: "Учебный тренажёр торговых решений и управления риском.", images: ["/opengraph-image"], type: "website", url: "/" }
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru" suppressHydrationWarning className={`${inter.variable} ${playfair.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: "try{document.documentElement.classList.toggle('dark',localStorage.getItem('trademind_theme')==='dark')}catch{}" }} /></head>
      <body><LanguageProvider><ErrorMonitoring enabled={Boolean(process.env.SENTRY_DSN)} />{children}<SiteFooter /></LanguageProvider></body>
    </html>
  );
}
