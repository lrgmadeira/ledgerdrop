import { notFound } from "next/navigation";
import { db } from "@/db";
import { bankLandingPages } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { isLocale } from "@/lib/locales";
export const dynamic = "force-dynamic";
export default async function BankPage({ params }: { params: Promise<{ locale: string; bank: string }> }): Promise<React.ReactElement> {
  const { locale, bank } = await params;
  if (!isLocale(locale)) notFound();
  const [page] = await db.select().from(bankLandingPages).where(and(eq(bankLandingPages.bankSlug, bank), eq(bankLandingPages.locale, locale), eq(bankLandingPages.published, true))).limit(1);
  if (!page) notFound();
  return <main className="shell bank-page"><span className="eyebrow dark"><i />BANK STATEMENT CONVERTER</span><h1>{page.title}</h1><p className="intro">{page.description}</p>{page.content.sections.map((section) => <section key={section.heading}><h2>{section.heading}</h2><p>{section.body}</p></section>)}</main>;
}
