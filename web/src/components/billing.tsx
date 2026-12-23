"use client";
import { useEffect, useState } from "react";
import type { Locale } from "@/lib/locales";

export function PaymentStatus({
  checkout,
  locale,
}: {
  checkout: string;
  locale: Locale;
}) {
  const [delayed, setDelayed] = useState(false);
  const pt = locale === "pt";
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let count = 0;
    async function check() {
      try {
        const res = await fetch(
          "/api/billing?checkout=" + encodeURIComponent(checkout),
          { cache: "no-store" },
        );
        if (res.ok) {
          const data = await res.json();
          if (!stopped && data.paid) {
            location.replace(
              "/" +
                locale +
                "/dashboard?paid=" +
                encodeURIComponent(checkout) +
                (data.jobId ? "#job-" + data.jobId : ""),
            );
            return;
          }
        }
      } catch {}
      if (!stopped) {
        count++;
        if (count > 20) setDelayed(true);
        if (count < 180) timer = setTimeout(check, count > 20 ? 5000 : 1200);
      }
    }
    void check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [checkout, locale]);
  return (
    <p role="status">
      {delayed
        ? pt
          ? "Pagamento pendente. Após confirmação, aceda pelo email da compra."
          : "Payment pending. Once confirmed, sign in with your checkout email."
        : pt
          ? "A confirmar o pagamento…"
          : "Confirming payment…"}
    </p>
  );
}
export function ApiKey({ locale }: { locale: Locale }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(action: string) {
    setBusy(true);
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        body: new URLSearchParams({ locale, action }),
      });
      if (!res.ok) throw Error();
      setKey((await res.json()).key ?? "Revoked");
    } catch {
      setKey("Unable to update key");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="my-4">
      <h3>API</h3>
      <p>
        {locale === "pt"
          ? "Guarde a chave agora. Uma nova chave substitui a anterior."
          : "Save the key now. A new key replaces the previous one."}
      </p>
      <button
        disabled={busy}
        className="button dark-button"
        onClick={() => change("key")}
      >
        {locale === "pt" ? "Gerar chave API" : "Generate API key"}
      </button>
      <button
        disabled={busy}
        className="my-2 underline"
        onClick={() => change("revoke")}
      >
        {locale === "pt" ? "Revogar" : "Revoke"}
      </button>
      <output className="block break-all select-all">{key}</output>
    </div>
  );
}
