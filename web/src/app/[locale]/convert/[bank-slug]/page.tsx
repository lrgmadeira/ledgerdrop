import { Brand } from "@/components/brand";
import { rollout, canonicalSlug } from "@/lib/pilot";
import { permanentRedirect } from "next/navigation";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bankIndex } from "@/lib/banks";
import { copy, bankContent } from "@/lib/bank-copy";
import { alternate } from "@/lib/seo";
import { isLocale } from "@/lib/locales";
import { messages } from "@/lib/messages";
import { UploadForm } from "@/components/upload-form";
import { LocalePicker } from "@/components/locale-picker";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string; "bank-slug": string }> };
async function resolve({ params }: Props) {
  const { locale, "bank-slug": slug } = await params;
  const bank = bankIndex.get(canonicalSlug(slug));
  if (!isLocale(locale) || !bank) notFound();
  if (slug !== bank.slug)
    permanentRedirect(
      ("/" +
        locale +
        "/convert/" +
        bank.slug) as `/${typeof locale}/convert/${string}`,
    );
  return {
    bank,
    locale,
    ...bankContent(bank, locale),
    alternates: alternate(locale, "/convert/" + slug),
  };
}
export async function generateMetadata(props: Props) {
  const { bank, locale, title, description, alternates } = await resolve(props);
  return {
    robots: rollout().robots(locale, bank.slug),
    title: title + " | BancaGrid",
    description,
    alternates,
    openGraph: {
      siteName: "BancaGrid",
      title: title + " | BancaGrid",
      description,
      url: alternates.canonical,
    },
  };
}
export default async function Converter(props: Props) {
  const { bank, locale, title, description, content, alternates } =
    await resolve(props);
  const t = copy[locale],
    m = messages(locale);
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        inLanguage: locale,
        mainEntity: content.sections.map((q) => ({
          "@type": "Question",
          name: q.heading,
          acceptedAnswer: { "@type": "Answer", text: q.body },
        })),
      },
      {
        "@type": "SoftwareApplication",
        name: "BancaGrid",
        url: alternates.canonical,
        description,
        applicationCategory: "FinanceApplication",
        operatingSystem: "Web",
        offers: {
          "@type": "Offer",
          name: t.action,
          price: "0",
          priceCurrency: "EUR",
        },
      },
    ],
  };
  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(graph).replace(/</g, "\\u003c"),
        }}
      />
      <header className="topbar">
        <Brand locale={locale} />
        <Link className="text-sm" href={`/${locale}/banks`}>
          {t.directory}
        </Link>
        <LocalePicker
          languages={rollout().languages}
          locale={locale}
          label={m.locale}
        />
      </header>
      <section className="hero shell bank-convert">
        <div className="hero-copy">
          <span className="eyebrow">
            <i />
            {bank.name} · {bank.currency}
          </span>
          <h1>{title}</h1>
          <p className="intro">{description}</p>
          <ul className="grid gap-2 mt-6 text-sm">
            {t.trust.map((item) => (
              <li key={item}>✓ {item}</li>
            ))}
          </ul>
        </div>
        <div className="upload-card">
          <UploadForm
            locale={locale}
            defaultFormat={bank.preset}
            labels={{
              upload: m.upload,
              noUpload: m.noUpload,
              error: t.error,
              queued: t.pending,
            }}
          />
          <Link className="text-xs underline" href={`/${locale}/dashboard`}>
            {m.dashboard}
          </Link>
        </div>
      </section>
      <section className="shell pb-20">
        <h2 className="text-2xl mb-5">FAQ · {bank.name}</h2>
        {content.sections.map((q) => (
          <details key={q.heading} className="border-t py-4">
            <summary className="cursor-pointer font-semibold">
              {q.heading}
            </summary>
            <p className="mt-3 max-w-3xl">{q.body}</p>
          </details>
        ))}
      </section>
    </main>
  );
}
