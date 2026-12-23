import { cookies } from "next/headers";
import { EntryPrice } from "@/components/plans";
import { experiment } from "@/lib/experiment";
import { Help } from "@/components/help";
import Link from "next/link";
import { guidance } from "@/lib/guidance";
import { rollout } from "@/lib/pilot";
import { Attribution } from "@/components/attribution";
import { alternate, origin } from "@/lib/seo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, locales, localeNames } from "@/lib/locales";
import { messages } from "@/lib/messages";
import "../globals.css";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale: candidate } = await params;
  if (!isLocale(candidate)) return {};
  const copy = messages(candidate);
  return {
    title: copy.title.replace("\n", " ") + " | LedgerDrop",
    description: copy.intro,
    robots: rollout().robots(candidate),
    metadataBase: new URL(origin),
    alternates: alternate(candidate, ""),
    openGraph: {
      title: copy.title.replace("\n", " "),
      description: copy.intro,
      locale: candidate,
    },
  };
}
export default async function LocaleLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>): Promise<React.ReactElement> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale}>
      <body>
        <EntryPrice
          cents={experiment((await cookies()).get("ld_price")?.value).cents}
        >
          {children}
        </EntryPrice>
        <footer className="shell pb-6">
          <Link className="text-sm underline" href={`/${locale}/privacy`}>
            {guidance[locale].privacy}
          </Link>
          <Help locale={locale} />
        </footer>
        <Attribution locale={locale} />
        <div className="sr-only" aria-label="Available languages">
          {locales.map((code) => (
            <a key={code} href={`/${code}`}>
              {localeNames[code]}
            </a>
          ))}
        </div>
      </body>
    </html>
  );
}
