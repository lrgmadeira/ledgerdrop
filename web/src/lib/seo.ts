import { type Locale } from "./locales";
import { rollout } from "./pilot";
export const origin = new URL(
  process.env.NEXT_PUBLIC_APP_URL || "https://bancagrid.com",
).origin;
export function alternate(locale: Locale, path: string, policy = rollout()) {
  const locales = policy.languages;
  const url = (lang: Locale) => origin + "/" + lang + path;
  return {
    canonical: url(locale),
    languages: Object.fromEntries([
      ...locales.map((lang) => [lang, url(lang)]),
      ["x-default", url(locales.includes("en") ? "en" : locales[0]!)],
    ]),
  };
}
export function sitemapRows(policy = rollout()) {
  const { languages: locales, catalog: banks } = policy;
  return ["", "/banks", ...banks.map((b) => "/convert/" + b.slug)].flatMap(
    (path) =>
      locales.map((locale) => {
        const { canonical, languages } = alternate(locale, path, policy);
        return { url: canonical, alternates: { languages } };
      }),
  );
}
