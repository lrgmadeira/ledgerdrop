"use client";
import { useState } from "react";

export function UploadForm({ labels }: { labels: { upload: string; noUpload: string; queued: string; error: string } }): React.ReactElement {
  const [files, setFiles] = useState<FileList | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!files?.length) return;
    setBusy(true); setMessage("");
    const body = new FormData();
    for (const file of Array.from(files)) body.append("files", file);
    try {
      const response = await fetch("/api/conversions", { method: "POST", body });
      setMessage(response.ok ? labels.queued : labels.error);
      if (response.ok) setFiles(null);
    } catch { setMessage(labels.error); }
    finally { setBusy(false); }
  }
  return <form className="upload-form" onSubmit={submit}><label className="drop-zone"><span className="upload-arrow">↑</span><strong>{files?.length ? Array.from(files).map((file) => file.name).join(", ") : labels.upload}</strong><span>{labels.noUpload}</span><input type="file" name="files" accept="application/pdf,.pdf" multiple required onChange={(event) => setFiles(event.target.files)} /></label><button className="button upload-button" disabled={busy || !files?.length}>{busy ? "Uploading…" : labels.upload}<span>↗</span></button><div className="upload-result" aria-live="polite">{message}</div></form>;
}
