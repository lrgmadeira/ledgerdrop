import Link from "next/link";
import { notFound } from "next/navigation";
import { banks, countries } from "@/lib/banks";
import { copy } from "@/lib/bank-copy";
import { alternate } from "@/lib/seo";
import { isLocale, locales } from "@/lib/locales";
import { LocalePicker } from "@/components/locale-picker";
export const generateStaticParams = () => locales.map((locale) => ({ locale }));
type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return {
    title: copy[locale].directory + " | LedgerDrop",
    alternates: alternate(locale, "/banks"),
  };
}
export default async function Directory({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const region = new Intl.DisplayNames([locale], { type: "region" });
  return (
    <main>
      <header className="topbar">
        <Link className="brand" href={`/${locale}`}>
          LedgerDrop
        </Link>
        <LocalePicker locale={locale} label={copy[locale].directory} />
      </header>
      <section className="shell py-12">
        <h1 className="text-4xl font-semibold">{copy[locale].directory}</h1>
        <div className="grid gap-6 md:grid-cols-3 mt-10">
          {countries.map((c) => (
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
