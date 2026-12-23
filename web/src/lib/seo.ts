import { locales, type Locale } from "./locales";
import { banks } from "./banks";
export const origin = new URL(
  process.env.NEXT_PUBLIC_APP_URL || "https://ledgerdrop.eu",
).origin;
export function alternate(locale: Locale, path: string) {
  const url = (lang: Locale) => origin + "/" + lang + path;
  return {
    canonical: url(locale),
    languages: Object.fromEntries([
      ...locales.map((lang) => [lang, url(lang)]),
      ["x-default", url("en")],
    ]),
  };
}
export function sitemapRows() {
  return ["", "/banks", ...banks.map((b) => "/convert/" + b.slug)].flatMap(
    (path) =>
      locales.map((locale) => {
        const { canonical, languages } = alternate(locale, path);
        return { url: canonical, alternates: { languages } };
      }),
  );
}
