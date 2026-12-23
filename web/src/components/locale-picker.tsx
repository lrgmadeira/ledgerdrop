"use client";
import { localeNames, type Locale } from "@/lib/locales";
export function LocalePicker({
  locale,
  label,
  languages,
}: {
  locale: Locale;
  label: string;
  languages: readonly Locale[];
}): React.ReactElement {
  return (
    <label className="language-select">
      <span className="sr-only">{label}</span>
      <select
        aria-label={label}
        value={locale}
        onChange={(event) => {
          window.location.href =
            window.location.pathname.replace(
              /^\/[a-z]{2}/,
              "/" + event.target.value,
            ) +
            window.location.search +
            window.location.hash;
        }}
      >
        {!languages.includes(locale) && (
          <option value={locale} disabled hidden>
            {localeNames[locale]}
          </option>
        )}
        {languages.map((code) => (
          <option key={code} value={code}>
            {localeNames[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
