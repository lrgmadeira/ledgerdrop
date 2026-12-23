import Link from "next/link";
import { guidance } from "@/lib/guidance";
import { messages } from "@/lib/messages";
import type { Locale } from "@/lib/locales";
export function Help({
  locale,
  status,
}: {
  locale: Locale;
  status?: { credits: number; jobs: string[] };
}) {
  const g = guidance[locale],
    t = messages(locale);
  return (
    <details className="my-4 rounded-lg border bg-white p-4 text-sm">
      <summary className="cursor-pointer font-semibold">{g.help}</summary>
      <p className="my-3">{g.refusal}</p>
      <p>{g.review}</p>
      {Object.entries({
        Excel: g.excel,
        "EU CSV": g.eu,
        DATEV: g.datev,
        Xero: g.mapping,
        QuickBooks: g.mapping,
      }).map(([name, body]) => (
        <details key={name} className="my-2">
          <summary className="cursor-pointer">{name}</summary>
          <p>{body}</p>
        </details>
      ))}
      {status ? (
        <p>
          {t.available} · {status.credits} — {t.recentJobs} ·{" "}
          {status.jobs.join(", ") || t.noJobs}
        </p>
      ) : (
        <Link className="underline" href={`/${locale}/dashboard`}>
          {t.dashboard}
        </Link>
      )}
    </details>
  );
}
