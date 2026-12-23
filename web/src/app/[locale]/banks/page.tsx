import { Brand } from "@/components/brand";
import { messages } from "@/lib/messages";
import { rollout } from "@/lib/pilot";
import Link from "next/link";
import { notFound } from "next/navigation";
import { countries } from "@/lib/banks";
import { copy } from "@/lib/bank-copy";
import { alternate } from "@/lib/seo";
import { isLocale } from "@/lib/locales";
import { LocalePicker } from "@/components/locale-picker";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return {
    robots: rollout().robots(locale),
    title: copy[locale].directory + " | SaldoDrop",
    alternates: alternate(locale, "/banks"),
    openGraph: {
      title: copy[locale].directory + " | SaldoDrop",
      siteName: "SaldoDrop",
      url: alternate(locale, "/banks").canonical,
    },
  };
}
export default async function Directory({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const policy = rollout();
  const banks = policy.published(locale) ? policy.catalog : [];
  const region = new Intl.DisplayNames([locale], { type: "region" });
  return (
    <main>
      <header className="topbar">
        <Brand locale={locale} />
        <LocalePicker
          languages={policy.languages}
          locale={locale}
          label={messages(locale).locale}
        />
      </header>
      <section className="shell py-12">
        <h1 className="text-4xl font-semibold">{copy[locale].directory}</h1>
        <div className="grid gap-6 md:grid-cols-3 mt-10">
          {countries
            .filter((c) => banks.some((b) => b.country === c))
            .map((c) => (
              <section className="billing-card" key={c}>
                <h2>{region.of(c)}</h2>
                {banks
                  .filter((b) => b.country === c)
                  .sort((a, b) => a.name.localeCompare(b.name, locale))
                  .map((b) => (
                    <Link
                      prefetch={false}
                      className="block py-1 hover:underline"
                      key={b.slug}
                      href={`/${locale}/convert/${b.slug}`}
                    >
                      {b.name}
                    </Link>
                  ))}
              </section>
            ))}
        </div>
      </section>
    </main>
  );
}
