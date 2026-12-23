import { Brand } from "@/components/brand";
import { notFound } from "next/navigation";
import { guidance } from "@/lib/guidance";
import { isLocale } from "@/lib/locales";
import { alternate } from "@/lib/seo";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return {
    title: guidance[locale].privacy + " | SaldoDrop",
    alternates: alternate(locale, "/privacy"),
    openGraph: {
      title: guidance[locale].privacy + " | SaldoDrop",
      siteName: "SaldoDrop",
      url: alternate(locale, "/privacy").canonical,
    },
  };
}
export default async function Privacy({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const g = guidance[locale];
  const sender = process.env.RESEND_API_KEY
    ? "Resend"
    : process.env.SMTP_URL
      ? new URL(process.env.SMTP_URL).hostname
      : "—";
  return (
    <main className="shell max-w-3xl py-12 space-y-6">
      <Brand locale={locale} />
      <h1 className="text-3xl font-semibold">{g.privacy}</h1>
      <p>{g.host}</p>
      <p>
        {g.api}{" "}
        <a
          className="underline"
          href="https://developers.openai.com/api/docs/guides/your-data"
        >
          OpenAI ↗
        </a>
      </p>
      <p>
        {g.stripe} {sender}.
      </p>
      <p>{g.ads}</p>
    </main>
  );
}
