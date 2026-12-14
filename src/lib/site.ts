import type { Metadata } from "next";

export const siteUrl = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://127.0.0.1:3000")).replace(/\/$/, "");
export function pageMetadata(path: string, title: string): Metadata {
  return { title: `${title} · TradeMind Education`, alternates: { canonical: path }, openGraph: { title: `${title} · TradeMind Education`, url: path, images: ["/opengraph-image"], type: "website", locale: "ru_RU", alternateLocale: "en_US" } };
}
