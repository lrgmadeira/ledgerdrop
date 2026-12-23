"use client";
import { measurementChoice } from "./attribution";
import Link from "next/link";
import { PlanPicker } from "./plans";
import { useEffect, useState } from "react";
import { formats, previewSchema, type Preview } from "@/lib/preview";
import { messages } from "@/lib/messages";
import type { Locale } from "@/lib/locales";

const names = {
  xlsx: "Excel",
  csv: "CSV (1,25)",
  dot: "CSV (1.25)",
  eu: "Generic EU Accounting",
  datev: "DATEV ASCII",
  xero: "Xero CSV",
  quickbooks: "QuickBooks CSV",
};
export function JobPreview({
  id,
  locale,
  defaultFormat = "xlsx",
}: {
  id: string;
  locale: Locale;
  defaultFormat?: string;
}) {
  const [data, setData] = useState<Preview>();
  const [error, setError] = useState("");
  const [pay, setPay] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [format, setFormat] = useState<(typeof formats)[number]>(
    formats.find((f) => f === defaultFormat) ?? "xlsx",
  );
  const t = messages(locale);
  const url = "/api/conversions/" + id;
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const res = await fetch(url, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const job = await res.json();
        if (job.result) {
          setData(previewSchema.parse(job.result));
          setUnlocked(job.unlocked === true);
          if (measurementChoice() === "yes")
            void fetch("/api/attribution", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ job: id }),
              keepalive: true,
            }).catch(() => undefined);
        } else if (job.status === "failed") setError(job.error || t.error);
        else timer = setTimeout(poll, 1800);
      } catch {
        if (!controller.signal.aborted) setError(t.error);
      }
    }
    void poll();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [id, url, t.error]);
  async function save() {
    setBusy(true);
    try {
      const res = await fetch(url + "/download?format=" + format, {
        method: "POST",
      });
      if (res.status === 402) {
        setPay(true);
        return;
      }
      if (!res.ok) throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download =
        "LedgerDrop-" + format + (format === "xlsx" ? ".xlsx" : ".csv");
      a.click();
      setUnlocked(true);
      setPay(false);
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">{t.queued}…</p>;
  const pt = locale === "pt";
  return (
    <section className="my-4 rounded-lg bg-white p-3 text-sm">
      <strong
        className={
          data.verification_status === "VERIFIED"
            ? "text-green-800"
            : "text-amber-800"
        }
      >
        {data.verification_status === "VERIFIED"
          ? "✓ 100% Balance Verified"
          : "⚠ PARTIAL_WARNING"}
      </strong>
      <p>
        {data.transaction_count} {pt ? "movimentos" : "transactions"} ·{" "}
        {data.page_count} {pt ? "páginas" : "pages"}
      </p>
      <div className="overflow-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr>
              <th>{pt ? "Data" : "Date"}</th>
              <th>{pt ? "Descrição" : "Description"}</th>
              <th>{pt ? "Valor" : "Amount"}</th>
            </tr>
          </thead>
          <tbody>
            {data.preview.map((r) => (
              <tr key={r.page + "-" + r.row} className="border-t">
                <td>
                  {new Date(r.booking_date).toLocaleDateString(locale, {
                    timeZone: "UTC",
                  })}
                </td>
                <td className="p-2 break-all">{r.description}</td>
                <td className="whitespace-nowrap">
                  {new Intl.NumberFormat(locale, {
                    style: "currency",
                    currency: r.currency,
                  }).format(Number(r.amount))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.discrepancies.length > 0 && (
        <details>
          <summary>{pt ? "Divergências" : "Discrepancies"}</summary>
          {data.discrepancies.map((v, i) => (
            <p key={i}>
              p.{v.page} #{v.row ?? "–"} {v.reason} {v.expected} / {v.observed}{" "}
              Δ {v.difference}
            </p>
          ))}
        </details>
      )}
      {data.transaction_count > 0 && (
        <>
          <select
            className="my-3 border p-2"
            aria-label="Format"
            value={format}
            onChange={(e) =>
              setFormat(formats.find((f) => f === e.target.value) ?? "xlsx")
            }
          >
            {formats.map((f) => (
              <option key={f} value={f}>
                {names[f]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="button dark-button"
            disabled={busy}
            onClick={save}
          >
            {unlocked
              ? pt
                ? "Descarregar"
                : "Download"
              : pt
                ? "Desbloquear Excel/CSV · " + data.page_count + " créditos"
                : "Unlock Full Excel/CSV · " + data.page_count + " credits"}
          </button>
        </>
      )}
      {pay && !unlocked && (
        <div>
          <PlanPicker locale={locale} jobId={id} pages={data.page_count} />
          <Link className="underline" href={`/${locale}/dashboard`}>
            {pt
              ? "Já tem créditos? Inicie sessão"
              : "Already have credits? Sign in"}
          </Link>
        </div>
      )}
    </section>
  );
}
