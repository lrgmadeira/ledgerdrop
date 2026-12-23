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
import { isLocale } from "@/lib/locales";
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
    title: copy.title.replace("\n", " ") + " | SaldoDrop",
    description: copy.intro,
    robots: rollout().robots(candidate),
    metadataBase: new URL(origin),
    applicationName: "SaldoDrop",
    icons: { icon: { url: "/saldodrop.svg", type: "image/svg+xml" } },
    alternates: alternate(candidate, ""),
    openGraph: {
      siteName: "SaldoDrop",
      url: alternate(candidate, "").canonical,
      title: copy.title.replace("\n", " ") + " | SaldoDrop",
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
    <html lang={locale} suppressHydrationWarning>
      <body>
        <div className="site-content">
          <EntryPrice
            cents={experiment((await cookies()).get("sd_price")?.value).cents}
          >
            {children}
          </EntryPrice>
          <footer className="shell pb-6">
            <Link className="text-sm underline" href={`/${locale}/privacy`}>
              {guidance[locale].privacy}
            </Link>
            <a
              className="ml-4 text-sm underline"
              href="mailto:support@saldodrop.com"
            >
              support@saldodrop.com
            </a>
            <Help locale={locale} />
          </footer>
        </div>
        <Attribution locale={locale} />
      </body>
    </html>
  );
}
