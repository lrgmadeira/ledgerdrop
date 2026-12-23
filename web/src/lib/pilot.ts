import { banks, bankIndex, markets, type Country } from "./banks";
import { locales, isLocale, type Locale } from "./locales";
export function canonicalSlug(value: string) {
  return value === "cgd"
    ? "caixa-geral-de-depositos"
    : value === "santander-portugal"
      ? "santander-pt"
      : value;
}
export function rollout(env: NodeJS.ProcessEnv = process.env) {
  const active = env.PILOT_MODE !== "false";
  const langs = (env.PILOT_ALLOWED_LOCALES ?? "pt,en")
    .split(",")
    .map((s) => s.trim());
  const slugs = (
    env.PILOT_ALLOWED_BANKS ??
    "revolut,millennium-bcp,caixa-geral-de-depositos,santander-pt,sparkasse"
  )
    .split(",")
    .map((s) => canonicalSlug(s.trim()));
  if (
    active &&
    (!langs.every(isLocale) || slugs.some((s) => !bankIndex.has(s)))
  )
    throw Error("Invalid pilot allowlist");
  const languages = active
    ? locales.filter((l) => langs.includes(l))
    : [...locales];
  const catalog = active ? banks.filter((b) => slugs.includes(b.slug)) : banks;
  function published(lang: Locale, slug?: string) {
    return (
      languages.includes(lang) &&
      (!slug || catalog.some((b) => b.slug === slug))
    );
  }
  function robots(lang: Locale, slug?: string) {
    const enabled = published(lang, slug);
    return { index: enabled, follow: enabled };
  }
  function marketLocale(c: Country) {
    const lang = markets[c][0];
    return languages.includes(lang)
      ? lang
      : languages.includes("en")
        ? "en"
        : languages[0]!;
  }
  return { active, languages, catalog, published, robots, marketLocale };
}
