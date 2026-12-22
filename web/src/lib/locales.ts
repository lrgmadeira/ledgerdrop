export const locales = ["en", "pt", "es", "fr", "de", "it", "nl", "pl"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const localeNames: Record<Locale, string> = { en: "English", pt: "Português", es: "Español", fr: "Français", de: "Deutsch", it: "Italiano", nl: "Nederlands", pl: "Polski" };
export function isLocale(value: string): value is Locale { return (locales as readonly string[]).includes(value); }
export function formatMoney(amountMinor: number, currency: string, locale: Locale): string {
  if (!Number.isSafeInteger(amountMinor)) throw new RangeError("Money must be an integer number of minor units");
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amountMinor / 100);
}
