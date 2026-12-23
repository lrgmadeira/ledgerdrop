"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { guidance } from "@/lib/guidance";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
  const scroll = useRef(0);
  // Only the content above the consent bar scrolls while it is open.
  useLayoutEffect(() => {
    const content = document.querySelector(".site-content");
    if (open) content?.scrollTo({ top: scroll.current, behavior: "instant" });
    else if (scroll.current)
      window.scrollTo({ top: scroll.current, behavior: "instant" });
  }, [open]);
  useEffect(() => {
    const choice = measurementChoice();
    if (!choice) {
      scroll.current = window.scrollY;
      setOpen(true);
    } else if (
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
    scroll.current = document.querySelector(".site-content")?.scrollTop ?? 0;
    setOpen(false);
  }
  return open ? (
    <aside className="consent-bar" aria-labelledby="consent-message">
      <div className="shell consent-inner">
        <p id="consent-message">
          {t.privacy}{" "}
          <Link className="underline" href={`/${locale}/privacy`}>
            {guidance[locale].privacy}
          </Link>
        </p>
        <div className="consent-actions">
          <button type="button" onClick={() => decide(false)}>
            {t.decline}
          </button>
          <button type="button" onClick={() => decide(true)}>
            {t.allow}
          </button>
        </div>
      </div>
    </aside>
  ) : (
    <div className="shell pb-4">
      <button
        className="text-xs underline"
        onClick={() => {
          scroll.current = window.scrollY;
          setOpen(true);
        }}
      >
        Google Ads · {t.allow} / {t.decline}
      </button>
    </div>
  );
}
