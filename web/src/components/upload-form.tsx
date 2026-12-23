"use client";
import { waitForAttribution } from "./attribution";
import { guidance } from "@/lib/guidance";
import { copy } from "@/lib/bank-copy";
import { JobPreview } from "./preview";
import type { Locale } from "@/lib/locales";
import { z } from "zod";
import { useRef, useState } from "react";

export function UploadForm({
  labels,
  defaultFormat = "xlsx",
  locale,
}: {
  locale: Locale;
  defaultFormat?: string;
  labels: { upload: string; noUpload: string; queued: string; error: string };
}): React.ReactElement {
  const picker = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<string[]>([]);
  const [files, setFiles] = useState<FileList | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(
    event: React.FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();
    if (busy) return;
    if (!files?.length) {
      picker.current?.click();
      return;
    }
    setBusy(true);
    setMessage("");
    const form = event.currentTarget;
    const body = new FormData();
    for (const file of Array.from(files)) body.append("files", file);
    try {
      await waitForAttribution();
      const response = await fetch("/api/conversions", {
        method: "POST",
        body,
      });
      if (response.status === 429) {
        setMessage(guidance[locale].limit);
        return;
      }
      if (!response.ok) throw Error();
      setJobs(
        z
          .object({ jobs: z.array(z.object({ id: z.string().uuid() })) })
          .parse(await response.json())
          .jobs.map((j) => j.id),
      );
      form.reset();
      setFiles(null);
    } catch {
      setMessage(labels.error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form className="upload-form" onSubmit={submit}>
        <label
          className="drop-zone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!busy && e.dataTransfer.files.length) {
              setMessage("");
              setFiles(e.dataTransfer.files);
            }
          }}
        >
          <span className="upload-arrow">↑</span>
          <strong>
            {files?.length
              ? Array.from(files)
                  .map((file) => file.name)
                  .join(", ")
              : copy[locale].file}
          </strong>
          <span>{labels.noUpload}</span>
          <input
            ref={picker}
            disabled={busy}
            type="file"
            name="files"
            accept="application/pdf,.pdf"
            multiple
            onChange={(event) => {
              setMessage("");
              setFiles(event.target.files);
            }}
          />
        </label>
        <p className="my-2 text-xs">
          {guidance[locale].free} {copy[locale].notice}
        </p>
        <button
          className="button upload-button"
          type="submit"
          disabled={busy}
          aria-busy={busy}
        >
          {busy
            ? copy[locale].pending
            : files?.length
              ? copy[locale].action
              : labels.upload}
          <span aria-hidden="true">↗</span>
        </button>
        <div className="upload-result" aria-live="polite">
          {message}
        </div>
      </form>
      {jobs.map((id) => (
        <JobPreview
          defaultFormat={defaultFormat}
          key={id}
          id={id}
          locale={locale}
        />
      ))}
    </>
  );
}
