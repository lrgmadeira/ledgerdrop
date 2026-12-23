"use client";
import { measurementChoice } from "./attribution";
import { guidance } from "@/lib/guidance";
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
  const g = guidance[locale];
  const [revision, refresh] = useState(0);
  const [deleted, setDeleted] = useState("");
  const [expired, setExpired] = useState(false);
  const [expiry, setExpiry] = useState(0);
  useEffect(() => {
    if (!expiry) return;
    const timeout = setTimeout(
      () => {
        setExpired(true);
        setData(undefined);
      },
      Math.max(0, expiry - Date.now()),
    );
    return () => clearTimeout(timeout);
  }, [expiry]);
  const url = "/api/conversions/" + id;
  useEffect(() => {
    if (deleted || expired) return;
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
        setExpiry(Date.parse(job.expiresAt));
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
        } else if (job.status === "failed")
          setError(
            ["Invalid PDF", "Password-protected PDF"].includes(job.error)
              ? g.invalid
              : t.error,
          );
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
  }, [id, url, t.error, g.invalid, revision, deleted, expired]);
  async function save() {
    setBusy(true);
    try {
      const res = await fetch(url + "/download?format=" + format, {
        method: "POST",
      });
      if (res.status === 202) {
        setData(undefined);
        setPay(false);
        refresh((v) => v + 1);
        return;
      }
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
  async function remove() {
    setBusy(true);
    try {
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) throw Error();
      setDeleted((await res.json()).deletedAt);
      setData(undefined);
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }
  if (deleted)
    return (
      <p role="status">
        {g.deleted} · {new Date(deleted).toLocaleString(locale)}
      </p>
    );
  if (expired)
    return (
      <p role="status">
        PDF · 30 min · {new Date(expiry).toLocaleString(locale)}
      </p>
    );
  const erase = (
    <button
      type="button"
      className="block my-3 text-xs underline"
      disabled={busy}
      onClick={remove}
    >
      {g.remove}
    </button>
  );
  if (error)
    return (
      <div role="alert">
        {error}
        {erase}
      </div>
    );
  if (!data)
    return (
      <div>
        <p role="status">{t.queued}…</p>
        {erase}
      </div>
    );
  const pt = locale === "pt";
  const missing = data.discrepancies.some((v) =>
    ["missing_opening", "missing_closing", "missing_running"].includes(
      v.reason,
    ),
  );
  return (
    <section className="my-4 rounded-lg bg-white p-3 text-sm">
      <strong
        className={
          data.verification_status === "VERIFIED"
            ? "text-green-800"
            : data.verification_status === "PARTIAL_WARNING"
              ? "text-amber-800"
              : "text-slate-700"
        }
      >
        {data.verification_status === "VERIFIED"
          ? "✓ " + g.verified
          : data.verification_status === "PREVIEW"
            ? g.free
            : data.verification_status === "BALANCES_MISSING"
              ? g.missing
              : g.flags}
      </strong>
      <p>
        {data.preview_only
          ? g.page + " 1 / " + data.page_count
          : g.page + " × " + data.page_count}{" "}
        · {data.transaction_count} {pt ? "movimentos" : "transactions"}
      </p>
      {missing && data.verification_status === "PREVIEW" && <p>{g.missing}</p>}
      <div className="overflow-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr>
              <th>{g.date}</th>
              <th>{g.description}</th>
              <th>{g.amount}</th>
            </tr>
          </thead>
          <tbody>
            {data.preview.map((r) => (
              <tr
                key={r.page + "-" + r.row}
                className={
                  data.discrepancies.some(
                    (v) =>
                      v.page === r.page && (v.row === null || v.row === r.row),
                  )
                    ? "border-t bg-amber-100 text-amber-950"
                    : "border-t"
                }
              >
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
          <summary>{g.flags}</summary>
          {data.discrepancies.map((v, i) => (
            <p key={i}>
              p.{v.page} #{v.row ?? "–"} {v.reason} {v.expected} / {v.observed}{" "}
              Δ {v.difference}
            </p>
          ))}
        </details>
      )}
      {(data.transaction_count > 0 || data.page_count > 1) && (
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
              ? g.download
              : g.unlock +
                " Excel/CSV · " +
                data.page_count +
                " × " +
                t.perDocument}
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
      {erase}
    </section>
  );
}
