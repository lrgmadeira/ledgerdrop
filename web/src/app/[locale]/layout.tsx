import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, locales, localeNames } from "@/lib/locales";
import { messages } from "@/lib/messages";
import "../globals.css";

export const dynamicParams = false;
export function generateStaticParams(): Array<{ locale: string }> { return locales.map((locale) => ({ locale })); }
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale: candidate } = await params;
  if (!isLocale(candidate)) return {};
  const copy = messages(candidate);
  return {
    title: "LedgerDrop — bank statements to accounting-ready files",
    description: copy.intro,
    alternates: { canonical: `/${candidate}`, languages: Object.fromEntries(locales.map((locale) => [locale, `/${locale}`])) },
    openGraph: { title: copy.title.replace("\n", " "), description: copy.intro, locale: candidate },
  };
}
export default async function LocaleLayout({ children, params }: Readonly<{ children: React.ReactNode; params: Promise<{ locale: string }> }>): Promise<React.ReactElement> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <html lang={locale}><body>{children}<div className="sr-only" aria-label="Available languages">{locales.map((code) => <a key={code} href={`/${code}`}>{localeNames[code]}</a>)}</div></body></html>;
}
