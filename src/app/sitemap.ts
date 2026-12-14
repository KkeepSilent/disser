import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/auth/signin", "/auth/signup", "/simulator", "/demo", "/privacy", "/terms", "/cookies", "/contact", "/data-sources"].map(path => ({ url: `${siteUrl}${path}` }));
}
