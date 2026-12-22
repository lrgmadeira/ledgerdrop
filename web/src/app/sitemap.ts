import type { MetadataRoute } from "next";
import { locales } from "@/lib/locales";
export default function sitemap(): MetadataRoute.Sitemap {
  return locales.map((locale) => ({ url: `${process.env.NEXT_PUBLIC_APP_URL ?? "https://ledgerdrop.eu"}/${locale}`, lastModified: new Date(), alternates: { languages: Object.fromEntries(locales.map((language) => [language, `${process.env.NEXT_PUBLIC_APP_URL ?? "https://ledgerdrop.eu"}/${language}`])) } }));
}
