"use client";
import { locales, localeNames, type Locale } from "@/lib/locales";
export function LocalePicker({
  locale,
  label,
}: {
  locale: Locale;
  label: string;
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
            ) + window.location.search;
        }}
      >
        {locales.map((code) => (
          <option key={code} value={code}>
            {localeNames[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
