"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { copy } from "@/lib/bank-copy";
import type { Locale } from "@/lib/locales";

let pending = Promise.resolve();
export function waitForAttribution() {
  return pending;
}
export function measurementChoice() {
  try {
    return localStorage.getItem("ld_measure");
  } catch {
    return "no";
  }
}
function save(consent: boolean, locale: Locale, path: string) {
  const query = new URLSearchParams(location.search);
  const slug =
    path.split("/")[2] === "convert" ? path.split("/")[3] : undefined;
  const fields = Object.fromEntries(
    ["utm_source", "utm_medium", "utm_campaign", "utm_term", "gclid", "market"]
      .filter((k) => query.has(k))
      .map((k) => [k, query.get(k)]),
  );
  pending = fetch("/api/attribution", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      consent
        ? { consent, locale, ...fields, landing_bank_slug: slug }
        : { consent: false },
    ),
    signal: AbortSignal.timeout(3500),
  }).then(
    () => undefined,
    () => undefined,
  );
}
export function Attribution({ locale }: { locale: Locale }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const t = copy[locale];
  useEffect(() => {
    const choice = measurementChoice();
    if (!choice) setOpen(true);
    else if (
      choice === "yes" &&
      (path === "/" + locale ||
        path.endsWith("/dashboard") ||
        path.includes("/convert/") ||
        path.endsWith("/banks"))
    )
      save(true, locale, path);
  }, [path, locale]);
  function decide(allow: boolean) {
    try {
      localStorage.setItem("ld_measure", allow ? "yes" : "no");
    } catch {
      allow = false;
    }
    save(allow, locale, path);
    setOpen(false);
  }
  return open ? (
    <aside className="fixed bottom-3 left-3 right-3 z-20 max-w-lg rounded-xl border bg-white p-4 shadow-lg text-sm">
      <p>{t.privacy}</p>
      <div className="flex gap-4 mt-2">
        <button className="underline" onClick={() => decide(true)}>
          {t.allow}
        </button>
        <button className="underline" onClick={() => decide(false)}>
          {t.decline}
        </button>
      </div>
    </aside>
  ) : (
    <div className="shell pb-4">
      <button className="text-xs underline" onClick={() => setOpen(true)}>
        Google Ads · {t.allow} / {t.decline}
      </button>
    </div>
  );
}
