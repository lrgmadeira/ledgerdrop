import { canonicalSlug } from "@/lib/pilot";
import { permanentRedirect, notFound } from "next/navigation";
import { bankIndex } from "@/lib/banks";
import { isLocale } from "@/lib/locales";
export default async function LegacyBank({
  params,
}: {
  params: Promise<{ locale: string; bank: string }>;
}) {
  const { locale, bank } = await params;
  if (!isLocale(locale) || !bankIndex.has(canonicalSlug(bank))) notFound();
  permanentRedirect(`/${locale}/convert/${canonicalSlug(bank)}`);
}
